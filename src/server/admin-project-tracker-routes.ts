import { type Context, Hono } from 'hono';
import { isRecord } from '../team/token-check.ts';
import {
  decryptConnectionToken,
  decryptProjectTrackerToken,
  encryptProjectTrackerToken,
} from '../team/token-cipher.ts';
import {
  KEY_UNREADABLE,
  NO_SECRET_KEY,
  type TrackerRefusal,
} from '../trackers/connection-types.ts';
import type { StoredConnection } from '../trackers/connections.ts';
import { checkProjectTracker } from '../trackers/project-check.ts';
import {
  type TrackerChoice,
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
import { pathId } from './path-id.ts';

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

function keyOf(
  key: Buffer,
  stored: StoredProjectTracker,
  connection: StoredConnection,
  token: string | null | undefined,
): string | undefined {
  if (typeof token === 'string') return token;
  if (token === undefined && stored.ownToken !== null) {
    return decryptProjectTrackerToken(
      key,
      stored.id,
      stored.ownToken.ciphertext,
    );
  }
  return decryptConnectionToken(key, connection.id, connection.tokenCiphertext);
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

interface Ready {
  connection: StoredConnection;
  factory: ProjectTrackerFactory;
}

async function ready(
  c: Context<AuthEnv>,
  t: TrackerContext,
  stored: StoredProjectTracker,
  choice: TrackerChoice,
): Promise<Ready | Response> {
  const connection = await t.fromDatabase(() =>
    t.store.find(choice.connection),
  );
  if (connection === undefined) return c.json(CONNECTION_NOT_FOUND, 404);
  if ('status' in connection) return c.json(connection, 503);
  const { factory } = stored;
  if (factory === null) return c.json(NOT_COLLECTED, 409);
  const running = await jobsRunning(t, stored, connection, choice);
  if (running === true) return c.json(JOBS_RUNNING, 409);
  if (running !== false) return c.json(running, 503);
  return { connection, factory };
}

function newToken(
  c: Context<AuthEnv>,
  key: Buffer,
  id: number,
  token: string | null | undefined,
): { ciphertext: string; by: number } | null | 'keep' {
  if (token === undefined) return 'keep';
  if (token === null) return null;
  return {
    ciphertext: encryptProjectTrackerToken(key, id, token),
    by: c.get('account').id,
  };
}

async function choose(
  c: Context<AuthEnv>,
  t: TrackerContext,
  stored: StoredProjectTracker,
  choice: TrackerChoice,
): Promise<Response> {
  const found = await ready(c, t, stored, choice);
  if (found instanceof Response) return found;
  const { connection, factory } = found;
  const { secretKey } = t;
  if (secretKey.status !== 'ok') return c.json(NO_SECRET_KEY, 503);
  const key = keyOf(secretKey.key, stored, connection, choice.token);
  if (key === undefined) return c.json(KEY_UNREADABLE, 422);
  const check = await checkProjectTracker(t.linear, key, factory, {
    team: choice.team ?? connection.defaultScope,
    project: choice.project,
    label: choice.label,
  });
  if (check.status === 'refused') return c.json(check.refusal, 422);
  if (check.status === 'unreachable') return c.json(check.refusal, 503);
  return saved(c, t, stored.id, {
    connection: connection.id,
    team: choice.team,
    project: check.project,
    label: choice.label,
    token: newToken(c, secretKey.key, stored.id, choice.token),
  });
}

async function put(c: Context<AuthEnv>, t: TrackerContext): Promise<Response> {
  const id = pathId(c.req.param('id') ?? '');
  if (id === undefined) return c.json(NOT_FOUND, 404);
  const stored = await t.fromDatabase(() => t.projects.find(id));
  if (stored === undefined) return c.json(NOT_FOUND, 404);
  if ('status' in stored) return c.json(stored, 503);
  const fields = trackerFields(await jsonObject(c));
  if (!fields.ok) {
    const { field, message } = fields;
    const body: TrackerRefusal = { error: 'INVALID_FIELD', message, field };
    return c.json(body, 400);
  }
  const choice = fields.value;
  if (choice.connection === null) {
    return saved(c, t, id, { connection: null });
  }
  return choose(c, t, stored, { ...choice, connection: choice.connection });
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
  return routes;
}
