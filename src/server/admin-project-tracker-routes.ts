import { type Context, Hono } from 'hono';
import { isRecord } from '../team/token-check.ts';
import {
  decryptConnectionToken,
  encryptProjectTrackerToken,
} from '../team/token-cipher.ts';
import {
  KEY_UNREADABLE,
  NO_SECRET_KEY,
  type TrackerKind,
  type TrackerRefusal,
} from '../trackers/connection-types.ts';
import type { StoredConnection } from '../trackers/connections.ts';
import { checkJiraProjectTracker } from '../trackers/jira-project-check.ts';
import {
  type ProjectCheck,
  checkProjectTracker,
} from '../trackers/project-check.ts';
import {
  type TrackerChoice,
  connectionIdOf,
  trackerFields,
} from '../trackers/project-tracker-fields.ts';
import {
  CONNECTION_NOT_FOUND,
  JOBS_RUNNING,
  NOT_COLLECTED,
  type ProjectTrackerFactory,
  type ProjectTrackerResponse,
} from '../trackers/project-tracker-types.ts';
import {
  type StoredProjectTracker,
  projectTrackerOf,
  settingOf,
  trackerChanged,
} from '../trackers/project-tracker-read.ts';
import type {
  NewProjectTracker,
  SaveTrackerResult,
} from '../trackers/project-trackers.ts';
import type { TrackerSource } from './admin-tracker-routes.ts';
import type { ApiContext, Unreachable } from './api-context.ts';
import type { AuthEnv } from './auth-routes.ts';
import { trackerOptions } from './admin-project-tracker-options.ts';
import { pathId } from './path-id.ts';
import { keyOf } from './project-tracker-key.ts';

type TrackerContext = TrackerSource & ApiContext;

const NOT_FOUND = { error: 'Not found' };

async function jsonObject(c: Context): Promise<Record<string, unknown>> {
  const body: unknown = await c.req.json().catch(() => undefined);
  return isRecord(body) ? body : {};
}

async function answer(
  c: Context<AuthEnv>,
  t: TrackerContext,
  id: number,
): Promise<Response> {
  const stored = await t.fromDatabase(() => t.projects.find(id));
  if (stored === undefined) return c.json(NOT_FOUND, 404);
  if ('status' in stored) return c.json(stored, 503);
  const body: ProjectTrackerResponse = projectTrackerOf(
    stored,
    t.refreshSeconds,
  );
  return c.json(body, 200);
}

async function saved(
  c: Context<AuthEnv>,
  t: TrackerContext,
  id: number,
  tracker: NewProjectTracker,
): Promise<Response> {
  const result: SaveTrackerResult | Unreachable = await t.fromDatabase(() =>
    t.projects.save(id, tracker),
  );
  if (typeof result !== 'string') return c.json(result, 503);
  if (result === 'missing') return c.json(NOT_FOUND, 404);
  if (result === 'connection-missing') {
    return c.json(CONNECTION_NOT_FOUND, 404);
  }
  if (result === 'jobs-running') return c.json(JOBS_RUNNING, 409);
  return answer(c, t, id);
}

async function jobsRunning(
  t: TrackerContext,
  stored: StoredProjectTracker,
  connection: StoredConnection,
  choice: TrackerChoice,
): Promise<boolean | Unreachable> {
  const changed = trackerChanged(settingOf(stored), {
    connection: connection.id,
    effectiveTeam: choice.team ?? connection.defaultScope,
    project: choice.project,
    label: choice.label,
  });
  if (!changed) return false;
  return t.fromDatabase(() => t.projects.hasOpenJobs(stored.id));
}

interface Chosen {
  stored: StoredProjectTracker;
  choice: TrackerChoice;
}

interface Ready {
  connection: StoredConnection;
  factory: ProjectTrackerFactory;
}

async function ready(
  c: Context<AuthEnv>,
  t: TrackerContext,
  { stored, choice }: Chosen,
  connection: StoredConnection | undefined,
): Promise<Ready | Response> {
  if (connection === undefined) return c.json(CONNECTION_NOT_FOUND, 404);
  const { factory } = stored;
  if (factory === null) return c.json(NOT_COLLECTED, 409);
  const running = await jobsRunning(t, stored, connection, choice);
  if (running === true) return c.json(JOBS_RUNNING, 409);
  if (running !== false) return c.json(running, 503);
  return { connection, factory };
}

type TokenChange = { ciphertext: string; by: number } | null | 'keep';

function newToken(
  c: Context<AuthEnv>,
  key: Buffer,
  id: number,
  token: string | null | undefined,
): TokenChange {
  if (token === undefined) return 'keep';
  if (token === null) return null;
  return {
    ciphertext: encryptProjectTrackerToken(key, id, token),
    by: c.get('account').id,
  };
}

interface Checked {
  check: ProjectCheck;
  token: TokenChange;
}

async function jiraChecked(
  t: TrackerContext,
  key: Buffer,
  { connection, factory }: Ready,
  choice: TrackerChoice,
): Promise<Checked | undefined> {
  const token = decryptConnectionToken(
    key,
    connection.id,
    connection.tokenCiphertext,
  );
  if (token === undefined) return undefined;
  const { site, email } = connection;
  const reader = {
    transport: t.jira,
    credentials: { site, email: email ?? '', token },
    ...(t.jiraClock === undefined ? {} : { clock: t.jiraClock }),
  };
  const check = await checkJiraProjectTracker(reader, factory, {
    team: choice.team ?? connection.defaultScope,
    label: choice.label,
  });
  return { check, token: null };
}

async function checked(
  c: Context<AuthEnv>,
  t: TrackerContext,
  { connection, factory }: Ready,
  { stored, choice }: Chosen,
): Promise<Checked | Response> {
  const { secretKey } = t;
  if (secretKey.status !== 'ok') return c.json(NO_SECRET_KEY, 503);
  if (connection.kind === 'jira') {
    const jira = await jiraChecked(
      t,
      secretKey.key,
      { connection, factory },
      choice,
    );
    return jira ?? c.json(KEY_UNREADABLE, 422);
  }
  const key = keyOf(secretKey.key, stored, connection, choice.token);
  if (key === undefined) return c.json(KEY_UNREADABLE, 422);
  const check = await checkProjectTracker(t.linear, key, factory, {
    team: choice.team ?? connection.defaultScope,
    project: choice.project,
    label: choice.label,
  });
  return { check, token: newToken(c, secretKey.key, stored.id, choice.token) };
}

async function choose(
  c: Context<AuthEnv>,
  t: TrackerContext,
  chosen: Chosen,
  found: StoredConnection | undefined,
): Promise<Response> {
  const isReady = await ready(c, t, chosen, found);
  if (isReady instanceof Response) return isReady;
  const result = await checked(c, t, isReady, chosen);
  if (result instanceof Response) return result;
  const { check, token } = result;
  if (check.status === 'refused') return c.json(check.refusal, 422);
  if (check.status === 'unreachable') return c.json(check.refusal, 503);
  const { choice } = chosen;
  return saved(c, t, chosen.stored.id, {
    connection: isReady.connection.id,
    team: choice.team,
    project: check.project,
    label: choice.label,
    token,
  });
}

async function connectionFor(
  t: TrackerContext,
  id: number | null,
): Promise<StoredConnection | undefined | Unreachable> {
  if (id === null) return undefined;
  return t.fromDatabase(() => t.store.find(id));
}

function kindOf(
  found: StoredConnection | undefined | Unreachable,
): TrackerKind {
  return found === undefined || 'status' in found ? 'linear' : found.kind;
}

async function put(c: Context<AuthEnv>, t: TrackerContext): Promise<Response> {
  const id = pathId(c.req.param('id') ?? '');
  if (id === undefined) return c.json(NOT_FOUND, 404);
  const stored = await t.fromDatabase(() => t.projects.find(id));
  if (stored === undefined) return c.json(NOT_FOUND, 404);
  if ('status' in stored) return c.json(stored, 503);
  const body = await jsonObject(c);
  const found = await connectionFor(t, connectionIdOf(body));
  const fields = trackerFields(body, kindOf(found));
  if (!fields.ok) {
    const { field, message } = fields;
    const refusal: TrackerRefusal = { error: 'INVALID_FIELD', message, field };
    return c.json(refusal, 400);
  }
  const choice = fields.value;
  if (choice.connection === null) {
    return saved(c, t, id, { connection: null });
  }
  if (found !== undefined && 'status' in found) return c.json(found, 503);
  const chosen = {
    stored,
    choice: { ...choice, connection: choice.connection },
  };
  return choose(c, t, chosen, found);
}

export function projectTrackerRoutes(
  source: TrackerSource,
  context: ApiContext,
): Hono<AuthEnv> {
  const t: TrackerContext = { ...source, ...context };
  const routes = new Hono<AuthEnv>();
  routes.get('/:id/tracker', async (c) => {
    const id = pathId(c.req.param('id'));
    return id === undefined ? c.json(NOT_FOUND, 404) : answer(c, t, id);
  });
  routes.put('/:id/tracker', (c) => put(c, t));
  routes.get('/:id/tracker/options', (c) => trackerOptions(c, t));
  return routes;
}
