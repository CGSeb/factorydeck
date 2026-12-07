import type { Context } from 'hono';
import {
  KEY_UNREADABLE,
  NO_SECRET_KEY,
  type TrackerRefusal,
} from '../trackers/connection-types.ts';
import { teamField } from '../trackers/connection-fields.ts';
import { readLinearOptions } from '../trackers/linear-options.ts';
import { CONNECTION_NOT_FOUND } from '../trackers/project-tracker-types.ts';
import type { StoredProjectTracker } from '../trackers/project-tracker-read.ts';
import type { TrackerSource } from './admin-tracker-routes.ts';
import type { ApiContext } from './api-context.ts';
import type { AuthEnv } from './auth-routes.ts';
import { pathId } from './path-id.ts';
import { keyOf } from './project-tracker-key.ts';

export const CONNECTION_REQUIRED = 'Connection is required';

type TrackerContext = TrackerSource & ApiContext;

function invalid(field: string, message: string): TrackerRefusal {
  return { error: 'INVALID_FIELD', message, field };
}

function chosenTeam(value: string | undefined): string | TrackerRefusal | null {
  if (value === undefined) return null;
  const team = teamField(value);
  return team.ok ? team.value : invalid(team.field, team.message);
}

interface OptionsQuery {
  connection: number | undefined;
  team: string | null;
}

function queryOf(c: Context<AuthEnv>): OptionsQuery | TrackerRefusal {
  const connection = c.req.query('connection')?.trim() ?? '';
  if (connection === '') return invalid('connection', CONNECTION_REQUIRED);
  const team = chosenTeam(c.req.query('team'));
  if (team !== null && typeof team !== 'string') return team;
  return { connection: pathId(connection), team };
}

async function answer(
  c: Context<AuthEnv>,
  t: TrackerContext,
  stored: StoredProjectTracker,
  query: OptionsQuery,
): Promise<Response> {
  const { connection: id } = query;
  if (id === undefined) return c.json(CONNECTION_NOT_FOUND, 404);
  const connection = await t.fromDatabase(() => t.store.find(id));
  if (connection === undefined) return c.json(CONNECTION_NOT_FOUND, 404);
  if ('status' in connection) return c.json(connection, 503);
  const { secretKey } = t;
  if (secretKey.status !== 'ok') return c.json(NO_SECRET_KEY, 503);
  const key = keyOf(secretKey.key, stored, connection, undefined);
  if (key === undefined) return c.json(KEY_UNREADABLE, 422);
  const read = await readLinearOptions(
    t.linear,
    key,
    query.team ?? connection.defaultScope,
  );
  if (read.status === 'ok') return c.json(read.options, 200);
  const body: TrackerRefusal = { error: read.error, message: read.message };
  return c.json(body, read.status === 'refused' ? 422 : 503);
}

export async function trackerOptions(
  c: Context<AuthEnv>,
  t: TrackerContext,
): Promise<Response> {
  const id = pathId(c.req.param('id') ?? '');
  if (id === undefined) return c.json({ error: 'Not found' }, 404);
  const stored = await t.fromDatabase(() => t.projects.find(id));
  if (stored === undefined) return c.json({ error: 'Not found' }, 404);
  if ('status' in stored) return c.json(stored, 503);
  const query = queryOf(c);
  if ('error' in query) return c.json(query, 400);
  return answer(c, t, stored, query);
}
