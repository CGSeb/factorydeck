import type {
  TrackerConnection,
  TrackerKind,
} from '../trackers/connection-types.ts';
import {
  DATABASE_UNREACHABLE,
  OFFLINE,
  SERVER_UNREACHABLE,
  defaultFetch,
  failed,
  isRecord,
  refusedOn403,
  send,
  type Reply,
  unreachableOf,
} from './api-client.ts';

export type { TrackerConnection };

export const TRACKERS_URL = '/api/admin/trackers';

export type TrackersView =
  | {
      status: 'ok';
      refreshSeconds: number;
      secretKey: boolean;
      connections: TrackerConnection[];
    }
  | { status: 'unreachable'; refreshSeconds: number }
  | { status: 'refused'; refreshSeconds: number };

export type LoadTrackers = () => Promise<TrackersView | undefined>;

export interface TrackerInput {
  kind: TrackerKind;
  name: string;
  site: string;
  email: string;
  team: string;
  token: string;
}

export type TrackerField = Exclude<keyof TrackerInput, 'kind'>;

export const TRACKER_INPUT_FIELDS: readonly TrackerField[] = [
  'name',
  'site',
  'email',
  'team',
  'token',
];

export type AddTrackerOutcome =
  | { status: 'added'; connection: TrackerConnection }
  | { status: 'invalid'; field: TrackerField; message: string }
  | { status: 'failed'; message: string };

export type AddTracker = (input: TrackerInput) => Promise<AddTrackerOutcome>;

export type TrackerChanges = Partial<
  Pick<TrackerInput, 'name' | 'email' | 'team' | 'token'>
>;

export type TrackerRefusal = Extract<
  AddTrackerOutcome,
  { status: 'invalid' | 'failed' }
>;

export type SaveTrackerOutcome =
  | { status: 'saved'; connection: TrackerConnection }
  | { status: 'missing' }
  | TrackerRefusal;

export type SaveTracker = (
  id: number,
  changes: TrackerChanges,
) => Promise<SaveTrackerOutcome>;

export type RemoveTrackerOutcome =
  | { status: 'removed' }
  | { status: 'missing' }
  | { status: 'failed'; message: string };

export type RemoveTracker = (id: number) => Promise<RemoveTrackerOutcome>;

function isAccount(value: unknown): boolean {
  return (
    value === null ||
    (isRecord(value) &&
      typeof value['id'] === 'number' &&
      typeof value['name'] === 'string')
  );
}

export function isConnection(value: unknown): value is TrackerConnection {
  return (
    isRecord(value) &&
    typeof value['id'] === 'number' &&
    (value['kind'] === 'linear' || value['kind'] === 'jira') &&
    typeof value['name'] === 'string' &&
    typeof value['site'] === 'string' &&
    typeof value['defaultScope'] === 'string' &&
    (value['email'] === null || typeof value['email'] === 'string') &&
    typeof value['tokenSetAt'] === 'string' &&
    isAccount(value['tokenSetBy']) &&
    typeof value['createdAt'] === 'string'
  );
}

export function trackersLoader(
  fetchImpl: typeof fetch = defaultFetch,
): LoadTrackers {
  return async () => {
    try {
      const response = await fetchImpl(TRACKERS_URL);
      const refused = refusedOn403(response.status);
      if (refused !== undefined) return refused;
      if (response.status !== 200 && response.status !== 503) return undefined;
      const body: unknown = await response.json();
      if (!isRecord(body) || typeof body['refreshSeconds'] !== 'number') {
        return undefined;
      }
      const refreshSeconds = body['refreshSeconds'];
      if (response.status === 503) {
        return body['status'] === 'unreachable'
          ? { status: 'unreachable', refreshSeconds }
          : undefined;
      }
      const connections = body['connections'];
      if (
        body['status'] !== 'ok' ||
        !Array.isArray(connections) ||
        !connections.every(isConnection)
      ) {
        return undefined;
      }
      return {
        status: 'ok',
        refreshSeconds,
        secretKey: body['secretKey'] === true,
        connections,
      };
    } catch {
      return undefined;
    }
  };
}

const FIELD_OF_ERROR: Readonly<Record<string, TrackerField>> = {
  NAME_TAKEN: 'name',
  NO_TEAM: 'team',
  BAD_TOKEN: 'token',
  KEY_UNREADABLE: 'token',
};

function fieldOf(
  status: number,
  body: Record<string, unknown>,
): TrackerField | undefined {
  const error = body['error'];
  const known = typeof error === 'string' ? FIELD_OF_ERROR[error] : undefined;
  if (known !== undefined) return known;
  const field = body['field'];
  if (status !== 400 || error !== 'INVALID_FIELD') return undefined;
  return TRACKER_INPUT_FIELDS.find((name) => name === field);
}

function refusalOf(status: number, body: unknown): TrackerRefusal {
  if (status === 401 || !isRecord(body)) return failed();
  if (status === 503 && body['status'] === 'unreachable') {
    return failed(DATABASE_UNREACHABLE);
  }
  const message = body['message'];
  if (typeof message !== 'string' || message === '') return failed();
  const field = fieldOf(status, body);
  return field === undefined
    ? failed(message)
    : { status: 'invalid', field, message };
}

export function addedBody({
  kind,
  name,
  site,
  email,
  team,
  token,
}: TrackerInput): Record<string, string> {
  return kind === 'jira'
    ? { kind, name, site, email, team, token }
    : { kind, name, team, token };
}

export function trackerAdder(
  fetchImpl: typeof fetch = defaultFetch,
): AddTracker {
  return async (input) => {
    const reply = await send(fetchImpl, TRACKERS_URL, {
      method: 'POST',
      json: addedBody(input),
    });
    if (reply === OFFLINE) return failed();
    if (reply.status === 201 && isConnection(reply.body)) {
      return { status: 'added', connection: reply.body };
    }
    return refusalOf(reply.status, reply.body);
  };
}

function connectionUrl(id: number): string {
  return `${TRACKERS_URL}/${String(id)}`;
}

export function trackerSaver(
  fetchImpl: typeof fetch = defaultFetch,
): SaveTracker {
  return async (id, changes) => {
    const reply = await send(fetchImpl, connectionUrl(id), {
      method: 'PATCH',
      json: changes,
    });
    if (reply === OFFLINE) return failed();
    if (reply.status === 404) return { status: 'missing' };
    if (reply.status === 200 && isConnection(reply.body)) {
      return { status: 'saved', connection: reply.body };
    }
    return refusalOf(reply.status, reply.body);
  };
}

function removalRefusal({ status, body }: Reply): string {
  if (status !== 409) return unreachableOf(status);
  const message = isRecord(body) ? body['message'] : undefined;
  return typeof message === 'string' && message !== ''
    ? message
    : SERVER_UNREACHABLE;
}

export function trackerRemover(
  fetchImpl: typeof fetch = defaultFetch,
): RemoveTracker {
  return async (id) => {
    const reply = await send(fetchImpl, connectionUrl(id), {
      method: 'DELETE',
    });
    if (reply === OFFLINE) return failed();
    if (reply.status === 204) return { status: 'removed' };
    if (reply.status === 404) return { status: 'missing' };
    return failed(removalRefusal(reply));
  };
}
