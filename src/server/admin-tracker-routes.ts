import { type Context, Hono } from 'hono';
import { errorCode } from '../cli-ingest/store-batch.ts';
import { isRecord } from '../team/token-check.ts';
import {
  type SecretKey,
  decryptConnectionToken,
  encryptConnectionToken,
} from '../team/token-cipher.ts';
import {
  type ConnectionChanges,
  type FieldError,
  connectionChanges,
  newConnectionFields,
} from '../trackers/connection-fields.ts';
import {
  KEY_UNREADABLE,
  NOT_FOUND,
  NO_SECRET_KEY,
  type TrackerConnectionsResponse,
  type ProjectRef,
  type TrackerRefusal,
  UNSUPPORTED_KIND,
  defaultTeamInUse,
  nameTaken,
  otherWorkspace,
} from '../trackers/connection-types.ts';
import type {
  StoredConnection,
  TrackerConnectionStore,
  UpdateResult,
} from '../trackers/connections.ts';
import {
  type LinearCheck,
  type LinearTransport,
  checkLinearKey,
} from '../trackers/linear.ts';
import { connectionInUse } from '../trackers/project-tracker-types.ts';
import type { ProjectTrackerStore } from '../trackers/project-trackers.ts';
import type { ApiContext, Unreachable } from './api-context.ts';
import type { AuthEnv } from './auth-routes.ts';
import { pathId } from './path-id.ts';

export interface TrackerSource {
  secretKey: SecretKey;
  store: TrackerConnectionStore;
  linear: LinearTransport;
  projects: ProjectTrackerStore;
}

const RESTRICT_VIOLATION = '23001';

type TrackerContext = TrackerSource & ApiContext;

async function jsonObject(c: Context): Promise<Record<string, unknown>> {
  const body: unknown = await c.req.json().catch(() => undefined);
  return isRecord(body) ? body : {};
}

function invalid({ field, message }: FieldError): TrackerRefusal {
  return { error: 'INVALID_FIELD', message, field };
}

function refused(
  c: Context<AuthEnv>,
  check: Exclude<LinearCheck, { status: 'ok' }>,
): Response {
  const body: TrackerRefusal = { error: check.error, message: check.message };
  return c.json(body, check.status === 'refused' ? 422 : 503);
}

async function takenAnswer(
  c: Context<AuthEnv>,
  { store, fromDatabase }: TrackerContext,
  name: string,
  except?: number,
): Promise<Response | undefined> {
  const taken = await fromDatabase(() => store.nameTaken(name, except));
  if (taken === false) return undefined;
  if (taken === true) return c.json(nameTaken(name), 409);
  return c.json(taken, 503);
}

function updatedAnswer(
  c: Context<AuthEnv>,
  result: UpdateResult | Unreachable,
  name: string | undefined,
): Response {
  if (result.status === 'unreachable') return c.json(result, 503);
  if (result.status === 'missing') return c.json(NOT_FOUND, 404);
  if (result.status === 'taken') return c.json(nameTaken(name ?? ''), 409);
  return c.json(result.connection, 200);
}

async function create(
  c: Context<AuthEnv>,
  t: TrackerContext,
): Promise<Response> {
  const fields = newConnectionFields(await jsonObject(c));
  if (!fields.ok) return c.json(invalid(fields), 400);
  const { kind, name, team, token } = fields.value;
  if (kind !== 'linear') return c.json(UNSUPPORTED_KIND, 400);
  const taken = await takenAnswer(c, t, name);
  if (taken !== undefined) return taken;
  const { secretKey } = t;
  if (secretKey.status !== 'ok') return c.json(NO_SECRET_KEY, 503);
  const check = await checkLinearKey(t.linear, token, team);
  if (check.status !== 'ok') return refused(c, check);
  const created = await t.fromDatabase(() =>
    t.store.create({
      kind,
      name,
      site: check.urlKey,
      defaultScope: team,
      by: c.get('account').id,
      ciphertext: (id) => encryptConnectionToken(secretKey.key, id, token),
    }),
  );
  if (created.status === 'unreachable') return c.json(created, 503);
  if (created.status === 'taken') return c.json(nameTaken(name), 409);
  return c.json(created.connection, 201);
}

async function checkedChange(
  c: Context<AuthEnv>,
  t: TrackerContext,
  found: StoredConnection,
  { name, team, token }: ConnectionChanges,
): Promise<Response> {
  const { secretKey } = t;
  if (secretKey.status !== 'ok') return c.json(NO_SECRET_KEY, 503);
  const key =
    token ??
    decryptConnectionToken(secretKey.key, found.id, found.tokenCiphertext);
  if (key === undefined) return c.json(KEY_UNREADABLE, 422);
  const check = await checkLinearKey(t.linear, key, team ?? found.defaultScope);
  if (check.status !== 'ok') return refused(c, check);
  if (check.urlKey !== found.site) {
    return c.json(otherWorkspace(check.urlKey, found.site), 422);
  }
  const saved = await t.fromDatabase(() =>
    t.store.update(found.id, {
      ...(name === undefined ? {} : { name }),
      ...(team === undefined ? {} : { defaultScope: team }),
      ...(token === undefined
        ? {}
        : {
            ciphertext: encryptConnectionToken(secretKey.key, found.id, token),
          }),
      by: c.get('account').id,
    }),
  );
  return updatedAnswer(c, saved, name);
}

async function defaultTeamAnswer(
  c: Context<AuthEnv>,
  t: TrackerContext,
  found: StoredConnection,
  team: string | undefined,
): Promise<Response | undefined> {
  if (team === undefined || team === found.defaultScope) return undefined;
  const users = await t.fromDatabase(() => t.projects.onDefaultTeam(found.id));
  if ('status' in users) return c.json(users, 503);
  if (users.length > 0) return c.json(defaultTeamInUse(users), 409);
  return undefined;
}

async function conflictAnswer(
  c: Context<AuthEnv>,
  t: TrackerContext,
  found: StoredConnection,
  { name, team }: ConnectionChanges,
): Promise<Response | undefined> {
  if (name !== undefined) {
    const taken = await takenAnswer(c, t, name, found.id);
    if (taken !== undefined) return taken;
  }
  return defaultTeamAnswer(c, t, found, team);
}

async function change(
  c: Context<AuthEnv>,
  t: TrackerContext,
): Promise<Response> {
  const id = pathId(c.req.param('id') ?? '');
  if (id === undefined) return c.json(NOT_FOUND, 404);
  const found = await t.fromDatabase(() => t.store.find(id));
  if (found === undefined) return c.json(NOT_FOUND, 404);
  if ('status' in found) return c.json(found, 503);
  const fields = connectionChanges(await jsonObject(c));
  if (!fields.ok) return c.json(invalid(fields), 400);
  const { name, team, token } = fields.value;
  const conflict = await conflictAnswer(c, t, found, fields.value);
  if (conflict !== undefined) return conflict;
  if (team !== undefined || token !== undefined) {
    return checkedChange(c, t, found, fields.value);
  }
  if (name === undefined) {
    const { tokenCiphertext: _ciphertext, ...connection } = found;
    return c.json(connection, 200);
  }
  const by = c.get('account').id;
  const renamed = await t.fromDatabase(() => t.store.update(id, { name, by }));
  return updatedAnswer(c, renamed, name);
}

export async function removeUnused(
  { store, projects }: Pick<TrackerSource, 'store' | 'projects'>,
  id: number,
): Promise<boolean | ProjectRef[]> {
  const users = await projects.using(id);
  if (users.length > 0) return users;
  try {
    return await store.remove(id);
  } catch (error) {
    if (errorCode(error) !== RESTRICT_VIOLATION) throw error;
    return projects.using(id);
  }
}

async function remove(
  c: Context<AuthEnv>,
  t: TrackerContext,
): Promise<Response> {
  const id = pathId(c.req.param('id') ?? '');
  if (id === undefined) return c.json(NOT_FOUND, 404);
  const removed = await t.fromDatabase(() => removeUnused(t, id));
  if (removed === false) return c.json(NOT_FOUND, 404);
  if (Array.isArray(removed)) return c.json(connectionInUse(removed), 409);
  if (removed !== true) return c.json(removed, 503);
  return c.body(null, 204);
}

export function trackerRoutes(
  source: TrackerSource,
  context: ApiContext,
): Hono<AuthEnv> {
  const t: TrackerContext = { ...source, ...context };
  const routes = new Hono<AuthEnv>();
  routes.get('/', async (c) => {
    const body: TrackerConnectionsResponse = await t.fromDatabase(async () => ({
      status: 'ok',
      refreshSeconds: t.refreshSeconds,
      secretKey: t.secretKey.status === 'ok',
      connections: await t.store.list(),
    }));
    return c.json(body, body.status === 'ok' ? 200 : 503);
  });
  routes.post('/', (c) => create(c, t));
  routes.patch('/:id', (c) => change(c, t));
  routes.delete('/:id', (c) => remove(c, t));
  return routes;
}
