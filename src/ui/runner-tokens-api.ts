import type { RunnerTokenItem } from '../runners/runner-token-types.ts';
import {
  DATABASE_UNREACHABLE,
  OFFLINE,
  type Reply,
  SERVER_UNREACHABLE,
  defaultFetch,
  errorOf,
  failed,
  failureOf,
  isRecord,
  send,
} from './api-client.ts';
import { isProjectList } from './runner-projects-api.ts';
import type { RemoveOutcome } from './runners-api.ts';

export type { RunnerTokenItem };

export const RUNNER_TOKENS_URL = '/api/runner-tokens';

export type RunnerTokensView =
  | { status: 'ok'; tokens: RunnerTokenItem[] }
  | { status: 'unreachable' }
  | { status: 'forbidden' };

export type LoadRunnerTokens = () => Promise<RunnerTokensView | undefined>;

export interface CreatedRunnerToken {
  id: number;
  name: string;
  token: string;
}

export type CreateTokenOutcome =
  | { status: 'created'; token: CreatedRunnerToken }
  | { status: 'invalid'; message: string; field?: 'projects' }
  | { status: 'failed'; message: string; stored?: true };

export type CreateRunnerToken = (
  name: string,
  projects: 'all' | number[],
) => Promise<CreateTokenOutcome>;

export type RevokeRunnerToken = (id: number) => Promise<RemoveOutcome>;

function isAccount(value: unknown): value is RunnerTokenItem['createdBy'] {
  return (
    isRecord(value) &&
    typeof value['id'] === 'number' &&
    typeof value['name'] === 'string'
  );
}

function isToken(value: unknown): value is RunnerTokenItem {
  return (
    isRecord(value) &&
    typeof value['id'] === 'number' &&
    typeof value['name'] === 'string' &&
    isAccount(value['createdBy']) &&
    typeof value['createdAt'] === 'string' &&
    (value['lastUsedAt'] === null || typeof value['lastUsedAt'] === 'string') &&
    typeof value['runners'] === 'number' &&
    isProjectList(value['projects'])
  );
}

function tokensOf(body: unknown): RunnerTokensView | undefined {
  if (!isRecord(body) || body['status'] !== 'ok') return undefined;
  const tokens: unknown = body['tokens'];
  if (!Array.isArray(tokens) || !tokens.every(isToken)) return undefined;
  return { status: 'ok', tokens };
}

export function runnerTokensLoader(
  fetchImpl: typeof fetch = defaultFetch,
): LoadRunnerTokens {
  return async () => {
    try {
      const response = await fetchImpl(RUNNER_TOKENS_URL);
      if (response.status === 503) return { status: 'unreachable' };
      if (response.status === 403) return { status: 'forbidden' };
      if (response.status !== 200) return undefined;
      return tokensOf(await response.json());
    } catch {
      return undefined;
    }
  };
}

function createdOf(body: unknown): CreatedRunnerToken | undefined {
  if (
    isRecord(body) &&
    typeof body['id'] === 'number' &&
    typeof body['name'] === 'string' &&
    typeof body['token'] === 'string'
  ) {
    return { id: body['id'], name: body['name'], token: body['token'] };
  }
  return undefined;
}

function createOutcome({ status, body }: Reply): CreateTokenOutcome {
  if (status === 201) {
    const token = createdOf(body);
    return token === undefined
      ? { status: 'failed', message: SERVER_UNREACHABLE, stored: true }
      : { status: 'created', token };
  }
  if (status === 503) return failed(DATABASE_UNREACHABLE);
  const projects = isRecord(body) && body['field'] === 'projects';
  const message = errorOf(body) ?? SERVER_UNREACHABLE;
  if (status === 400 || status === 409) {
    return projects
      ? { status: 'invalid', message, field: 'projects' }
      : { status: 'invalid', message };
  }
  return failed(message);
}

export function runnerTokenCreator(
  fetchImpl: typeof fetch = defaultFetch,
): CreateRunnerToken {
  return async (name, projects) => {
    const reply = await send(fetchImpl, RUNNER_TOKENS_URL, {
      method: 'POST',
      json: { name, projects },
    });
    return reply === OFFLINE ? failed() : createOutcome(reply);
  };
}

export function runnerTokenRevoker(
  fetchImpl: typeof fetch = defaultFetch,
): RevokeRunnerToken {
  return async (id) => {
    const reply = await send(fetchImpl, `${RUNNER_TOKENS_URL}/${String(id)}`, {
      method: 'DELETE',
    });
    if (reply === OFFLINE) return failed();
    if (reply.status === 204 || reply.status === 404) {
      return { status: 'removed' };
    }
    return failureOf(reply);
  };
}
