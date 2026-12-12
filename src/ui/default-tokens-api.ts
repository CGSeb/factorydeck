import type {
  DefaultToken,
  DefaultTokenHost,
} from '../team/default-git-host-token.ts';
import { NO_SECRET_KEY } from '../team/git-host-kind.ts';
import type { WriteAccess } from '../team/write-access.ts';
import { writeAccessOf } from './git-host-token-api.ts';
import { DATABASE_UNREACHABLE, SERVER_UNREACHABLE } from './auth-api.ts';

export type { DefaultToken, DefaultTokenHost };

export const DEFAULT_TOKENS_URL = '/api/admin/git-host-tokens';

export type DefaultTokensView =
  | {
      status: 'ok';
      refreshSeconds: number;
      secretKey: boolean;
      tokens: DefaultToken[];
    }
  | { status: 'unreachable'; refreshSeconds: number };

export type LoadDefaultTokens = () => Promise<DefaultTokensView | undefined>;

export type SaveDefaultTokenOutcome =
  | { status: 'saved'; token: DefaultToken; writeAccess?: WriteAccess }
  | { status: 'invalid'; message: string }
  | { status: 'no-key'; message: string }
  | { status: 'failed'; message: string };

export type SaveDefaultToken = (
  host: DefaultTokenHost,
  token: string,
) => Promise<SaveDefaultTokenOutcome>;

export type RemoveDefaultTokenOutcome =
  { status: 'removed' } | { status: 'failed'; message: string };

export type RemoveDefaultToken = (
  host: DefaultTokenHost,
) => Promise<RemoveDefaultTokenOutcome>;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isHost(value: unknown): value is DefaultTokenHost {
  return value === 'github.com' || value === 'gitlab.com';
}

function isSetBy(value: unknown): value is { name: string } | null {
  return (
    value === null || (isRecord(value) && typeof value['name'] === 'string')
  );
}

export function isDefaultToken(value: unknown): value is DefaultToken {
  return (
    isRecord(value) &&
    isHost(value['host']) &&
    (value['gitHost'] === 'github' || value['gitHost'] === 'gitlab') &&
    typeof value['tokenSet'] === 'boolean' &&
    (value['tokenSetAt'] === null || typeof value['tokenSetAt'] === 'string') &&
    isSetBy(value['tokenSetBy']) &&
    typeof value['projects'] === 'number'
  );
}

function errorOf(body: unknown): string | undefined {
  const error = isRecord(body) ? body['error'] : undefined;
  return typeof error === 'string' && error !== '' ? error : undefined;
}

function tokenUrl(host: DefaultTokenHost): string {
  return `${DEFAULT_TOKENS_URL}/${host}`;
}

export function defaultTokensLoader(
  fetchImpl: typeof fetch = (...args) => fetch(...args),
): LoadDefaultTokens {
  return async () => {
    try {
      const response = await fetchImpl(DEFAULT_TOKENS_URL);
      if (response.status !== 200 && response.status !== 503) return undefined;
      const body: unknown = await response.json();
      if (!isRecord(body) || typeof body['refreshSeconds'] !== 'number') {
        return undefined;
      }
      const refreshSeconds = body['refreshSeconds'];
      if (body['status'] === 'unreachable') {
        return { status: 'unreachable', refreshSeconds };
      }
      const tokens: unknown = body['tokens'];
      if (
        body['status'] !== 'ok' ||
        !Array.isArray(tokens) ||
        !tokens.every(isDefaultToken)
      ) {
        return undefined;
      }
      return {
        status: 'ok',
        refreshSeconds,
        secretKey: body['secretKey'] === true,
        tokens,
      };
    } catch {
      return undefined;
    }
  };
}

function refusalOf(status: number, body: unknown): SaveDefaultTokenOutcome {
  const message = errorOf(body);
  if (status === 503) {
    if (message === NO_SECRET_KEY) return { status: 'no-key', message };
    return { status: 'failed', message: message ?? DATABASE_UNREACHABLE };
  }
  if (status === 401 || message === undefined) {
    return { status: 'failed', message: SERVER_UNREACHABLE };
  }
  if (status === 400 || status === 422) return { status: 'invalid', message };
  return { status: 'failed', message };
}

export function defaultTokenSaver(
  fetchImpl: typeof fetch = (...args) => fetch(...args),
): SaveDefaultToken {
  return async (host, token) => {
    let response: Response;
    try {
      response = await fetchImpl(tokenUrl(host), {
        method: 'PUT',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ token }),
      });
    } catch {
      return { status: 'failed', message: SERVER_UNREACHABLE };
    }
    const body: unknown = await response.json().catch(() => undefined);
    if (response.status === 200) {
      if (!isDefaultToken(body)) {
        return { status: 'failed', message: SERVER_UNREACHABLE };
      }
      const { host, gitHost, tokenSet, tokenSetAt, tokenSetBy, projects } =
        body;
      return {
        status: 'saved',
        token: { host, gitHost, tokenSet, tokenSetAt, tokenSetBy, projects },
        writeAccess: writeAccessOf(body),
      };
    }
    return refusalOf(response.status, body);
  };
}

export function defaultTokenRemover(
  fetchImpl: typeof fetch = (...args) => fetch(...args),
): RemoveDefaultToken {
  return async (host) => {
    let response: Response;
    try {
      response = await fetchImpl(tokenUrl(host), { method: 'DELETE' });
    } catch {
      return { status: 'failed', message: SERVER_UNREACHABLE };
    }
    if (response.status === 204) return { status: 'removed' };
    if (response.status === 503) {
      return { status: 'failed', message: DATABASE_UNREACHABLE };
    }
    return { status: 'failed', message: SERVER_UNREACHABLE };
  };
}
