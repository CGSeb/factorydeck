import type { Period } from '../overview/types.ts';
import type {
  SessionListResponse,
  SessionResponse,
  SessionState,
} from '../sessions/types.ts';
import { browserTimeZone, defaultFetch, fetchJson } from './api-client.ts';

export interface SessionFilters {
  period: Period;
  project: string | undefined;
  state: SessionState | undefined;
}

export type LoadSessions = (
  filters: SessionFilters,
  limit: number,
) => Promise<SessionListResponse | undefined>;

export type LoadSession = (id: string) => Promise<SessionResponse | undefined>;

function hasStatus(body: unknown, statuses: readonly string[]): boolean {
  return (
    typeof body === 'object' &&
    body !== null &&
    'status' in body &&
    typeof body.status === 'string' &&
    statuses.includes(body.status)
  );
}

function isListResponse(body: unknown): body is SessionListResponse {
  return hasStatus(body, ['ok', 'unreachable']);
}

function isSessionResponse(body: unknown): body is SessionResponse {
  return hasStatus(body, ['ok', 'not-found', 'unreachable']);
}

export function sessionsLoader(
  fetchImpl: typeof fetch = defaultFetch,
  timeZone: () => string = browserTimeZone,
): LoadSessions {
  return async ({ period, project, state }, limit) => {
    const query = new URLSearchParams({ period, tz: timeZone() });
    if (project !== undefined) query.set('project', project);
    if (state !== undefined) query.set('state', state);
    query.set('limit', String(limit));
    const body = await fetchJson(
      fetchImpl,
      `/api/sessions?${query.toString()}`,
    );
    return isListResponse(body) ? body : undefined;
  };
}

export function sessionLoader(
  fetchImpl: typeof fetch = defaultFetch,
): LoadSession {
  return async (id) => {
    const body = await fetchJson(
      fetchImpl,
      `/api/sessions/${encodeURIComponent(id)}`,
    );
    return isSessionResponse(body) ? body : undefined;
  };
}
