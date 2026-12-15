import type {
  DefaultToken,
  DefaultTokenHost,
} from '../team/default-git-host-token.ts';
import { NO_SECRET_KEY } from '../team/git-host-kind.ts';
import type { WriteAccess } from '../team/write-access.ts';
import { writeAccessOf } from './git-host-token-api.ts';
import {
  DATABASE_UNREACHABLE,
  OFFLINE,
  defaultFetch,
  errorOf,
  failed,
  fetchAdminView,
  isRecord,
  send,
  unreachableOf,
} from './api-client.ts';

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

function tokenUrl(host: DefaultTokenHost): string {
  return `${DEFAULT_TOKENS_URL}/${host}`;
}

export function defaultTokensLoader(
  fetchImpl: typeof fetch = defaultFetch,
): LoadDefaultTokens {
  return () =>
    fetchAdminView(
      fetchImpl,
      DEFAULT_TOKENS_URL,
      (body, refreshSeconds): DefaultTokensView | undefined => {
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
      },
    );
}

function refusalOf(status: number, body: unknown): SaveDefaultTokenOutcome {
  const message = errorOf(body);
  if (status === 503) {
    if (message === NO_SECRET_KEY) return { status: 'no-key', message };
    return failed(message ?? DATABASE_UNREACHABLE);
  }
  if (status === 401 || message === undefined) return failed();
  if (status === 400 || status === 422) return { status: 'invalid', message };
  return failed(message);
}

export function defaultTokenSaver(
  fetchImpl: typeof fetch = defaultFetch,
): SaveDefaultToken {
  return async (host, token) => {
    const reply = await send(fetchImpl, tokenUrl(host), {
      method: 'PUT',
      json: { token },
    });
    if (reply === OFFLINE) return failed();
    const { body } = reply;
    if (reply.status === 200) {
      if (!isDefaultToken(body)) return failed();
      const { host, gitHost, tokenSet, tokenSetAt, tokenSetBy, projects } =
        body;
      return {
        status: 'saved',
        token: { host, gitHost, tokenSet, tokenSetAt, tokenSetBy, projects },
        writeAccess: writeAccessOf(body),
      };
    }
    return refusalOf(reply.status, body);
  };
}

export function defaultTokenRemover(
  fetchImpl: typeof fetch = defaultFetch,
): RemoveDefaultToken {
  return async (host) => {
    const reply = await send(fetchImpl, tokenUrl(host), { method: 'DELETE' });
    if (reply === OFFLINE) return failed();
    if (reply.status === 204) return { status: 'removed' };
    return failed(unreachableOf(reply.status));
  };
}
