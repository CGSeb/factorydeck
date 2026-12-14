import type { Context } from 'hono';
import { decryptSecret } from '../team/token-cipher.ts';
import {
  KEY_UNREADABLE,
  NO_SECRET_KEY,
  type TrackerKind,
  type TrackerRefusal,
} from '../trackers/connection-types.ts';
import { jiraProjectField, teamField } from '../trackers/connection-fields.ts';
import type { StoredConnection } from '../trackers/connections.ts';
import { readJiraOptions } from '../trackers/jira-options.ts';
import {
  type LinearOptions,
  readLinearOptions,
} from '../trackers/linear-options.ts';
import { CONNECTION_NOT_FOUND } from '../trackers/project-tracker-types.ts';
import type { StoredProjectTracker } from '../trackers/project-tracker-read.ts';
import type { TrackerSource } from './admin-tracker-routes.ts';
import type { ApiContext, Unreachable } from './api-context.ts';
import type { AuthEnv } from './auth-routes.ts';
import { pathId } from './path-id.ts';
import { keyOf } from './project-tracker-key.ts';
import { NOT_FOUND } from './route-helpers.ts';

export const CONNECTION_REQUIRED = 'Connection is required';

type TrackerContext = TrackerSource & ApiContext;

type Found = StoredConnection | undefined | Unreachable;

function invalid(field: string, message: string): TrackerRefusal {
  return { error: 'INVALID_FIELD', message, field };
}

function chosenTeam(
  value: string | undefined,
  kind: TrackerKind,
): string | TrackerRefusal | null {
  if (value === undefined) return null;
  const team = kind === 'jira' ? jiraProjectField(value) : teamField(value);
  return team.ok ? team.value : invalid(team.field, team.message);
}

function kindOf(found: Found): TrackerKind {
  return found === undefined || 'status' in found ? 'linear' : found.kind;
}

function teamOf(c: Context<AuthEnv>, found: Found): string | null | Response {
  const connection = c.req.query('connection')?.trim() ?? '';
  if (connection === '') {
    return c.json(invalid('connection', CONNECTION_REQUIRED), 400);
  }
  const team = chosenTeam(c.req.query('team'), kindOf(found));
  return team !== null && typeof team !== 'string' ? c.json(team, 400) : team;
}

type OptionsRead =
  | { status: 'ok'; options: LinearOptions }
  | { status: 'refused' | 'unreachable'; error: string; message: string };

interface Target {
  stored: StoredProjectTracker;
  connection: StoredConnection;
  team: string;
}

async function jiraOptions(
  t: TrackerContext,
  key: Buffer,
  { connection, team }: Target,
): Promise<OptionsRead | undefined> {
  const token = decryptSecret(
    key,
    { kind: 'connection', connectionId: connection.id },
    connection.tokenCiphertext,
  );
  if (token === undefined) return undefined;
  const { site, email } = connection;
  const read = await readJiraOptions(
    {
      transport: t.jira,
      credentials: { site, email: email ?? '', token },
      ...(t.jiraClock === undefined ? {} : { clock: t.jiraClock }),
    },
    team,
  );
  return read.status === 'ok' ? { status: 'ok', options: read.value } : read;
}

async function linearOptions(
  t: TrackerContext,
  key: Buffer,
  { stored, connection, team }: Target,
): Promise<OptionsRead | undefined> {
  const linearKey = keyOf(key, stored, connection, undefined);
  if (linearKey === undefined) return undefined;
  return readLinearOptions(t.linear, linearKey, team);
}

async function answer(
  c: Context<AuthEnv>,
  t: TrackerContext,
  target: Target,
): Promise<Response> {
  const { secretKey } = t;
  if (secretKey.status !== 'ok') return c.json(NO_SECRET_KEY, 503);
  const read =
    target.connection.kind === 'jira'
      ? await jiraOptions(t, secretKey.key, target)
      : await linearOptions(t, secretKey.key, target);
  if (read === undefined) return c.json(KEY_UNREADABLE, 422);
  if (read.status === 'ok') return c.json(read.options, 200);
  const body: TrackerRefusal = { error: read.error, message: read.message };
  return c.json(body, read.status === 'refused' ? 422 : 503);
}

async function connectionFor(t: TrackerContext, c: Context): Promise<Found> {
  const id = pathId(c.req.query('connection')?.trim() ?? '');
  if (id === undefined) return undefined;
  return t.fromDatabase(() => t.store.find(id));
}

export async function trackerOptions(
  c: Context<AuthEnv>,
  t: TrackerContext,
): Promise<Response> {
  const id = pathId(c.req.param('id') ?? '');
  if (id === undefined) return c.json(NOT_FOUND, 404);
  const stored = await t.fromDatabase(() => t.projects.find(id));
  if (stored === undefined) return c.json(NOT_FOUND, 404);
  if ('status' in stored) return c.json(stored, 503);
  const found = await connectionFor(t, c);
  const team = teamOf(c, found);
  if (team instanceof Response) return team;
  if (found === undefined) return c.json(CONNECTION_NOT_FOUND, 404);
  if ('status' in found) return c.json(found, 503);
  return answer(c, t, {
    stored,
    connection: found,
    team: team ?? found.defaultScope,
  });
}
