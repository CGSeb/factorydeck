import { NO_SECRET_KEY } from '../team/git-host-kind.ts';
import type { GitHostKind } from '../team/host-cli.ts';
import type { WriteAccess } from '../team/write-access.ts';
import {
  DATABASE_UNREACHABLE,
  OFFLINE,
  defaultFetch,
  errorOf,
  failed,
  isRecord,
  send,
  unreachableOf,
} from './api-client.ts';
import { PROJECTS_URL } from './projects-api.ts';

export type { GitHostKind, WriteAccess };

export type GitHostField = 'token' | 'gitHost';

export interface TokenState {
  gitHost: GitHostKind | null;
  tokenSet: boolean;
  tokenSetAt: string | null;
  tokenSetBy: { name: string } | null;
}

export interface TokenInput {
  token: string;
  gitHost?: GitHostKind | undefined;
}

export type SaveTokenOutcome =
  | {
      status: 'saved';
      token: TokenState;
      defaultBranch: string;
      writeAccess?: WriteAccess;
    }
  | { status: 'invalid'; field: GitHostField; message: string }
  | { status: 'missing' }
  | { status: 'no-key' }
  | { status: 'failed'; message: string };

export type SaveToken = (
  id: number,
  input: TokenInput,
) => Promise<SaveTokenOutcome>;

export type RemoveTokenOutcome =
  | { status: 'removed' }
  | { status: 'missing' }
  | { status: 'failed'; message: string };

export type RemoveToken = (id: number) => Promise<RemoveTokenOutcome>;

function isGitHost(value: unknown): value is GitHostKind | null {
  return value === null || value === 'github' || value === 'gitlab';
}

function isSetBy(value: unknown): value is { name: string } | null {
  return (
    value === null || (isRecord(value) && typeof value['name'] === 'string')
  );
}

export function writeAccessOf(body: unknown): WriteAccess {
  const value = isRecord(body) ? body['writeAccess'] : undefined;
  return value === 'yes' || value === 'no' ? value : 'unknown';
}

function savedOf(body: unknown): SaveTokenOutcome | undefined {
  if (!isRecord(body)) return undefined;
  const { gitHost, tokenSetAt, tokenSetBy, defaultBranch } = body;
  if (
    !isGitHost(gitHost) ||
    body['tokenSet'] !== true ||
    typeof tokenSetAt !== 'string' ||
    !isSetBy(tokenSetBy) ||
    typeof defaultBranch !== 'string'
  ) {
    return undefined;
  }
  return {
    status: 'saved',
    token: { gitHost, tokenSet: true, tokenSetAt, tokenSetBy },
    defaultBranch,
    writeAccess: writeAccessOf(body),
  };
}

function fieldOf(body: unknown): GitHostField | undefined {
  const field = isRecord(body) ? body['field'] : undefined;
  return field === 'token' || field === 'gitHost' ? field : undefined;
}

function refusalOf(status: number, body: unknown): SaveTokenOutcome {
  if (status === 404) return { status: 'missing' };
  const message = errorOf(body);
  if (status === 503) {
    if (message === NO_SECRET_KEY) return { status: 'no-key' };
    return failed(message ?? DATABASE_UNREACHABLE);
  }
  if (status === 401 || message === undefined) return failed();
  const field = fieldOf(body);
  if ((status === 400 || status === 422) && field !== undefined) {
    return { status: 'invalid', field, message };
  }
  return failed(message);
}

function tokenUrl(id: number): string {
  return `${PROJECTS_URL}/${String(id)}/git-host`;
}

export function tokenSaver(fetchImpl: typeof fetch = defaultFetch): SaveToken {
  return async (id, input) => {
    const reply = await send(fetchImpl, tokenUrl(id), {
      method: 'PUT',
      json: input,
    });
    if (reply === OFFLINE) return failed();
    if (reply.status === 200) return savedOf(reply.body) ?? failed();
    return refusalOf(reply.status, reply.body);
  };
}

export function tokenRemover(
  fetchImpl: typeof fetch = defaultFetch,
): RemoveToken {
  return async (id) => {
    const reply = await send(fetchImpl, `${tokenUrl(id)}/token`, {
      method: 'DELETE',
    });
    if (reply === OFFLINE) return failed();
    if (reply.status === 204) return { status: 'removed' };
    if (reply.status === 404) return { status: 'missing' };
    return failed(unreachableOf(reply.status));
  };
}
