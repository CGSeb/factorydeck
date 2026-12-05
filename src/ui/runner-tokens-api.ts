import type { RunnerTokenItem } from '../runners/runner-token-types.ts';
import { DATABASE_UNREACHABLE, SERVER_UNREACHABLE } from './auth-api.ts';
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

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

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
  fetchImpl: typeof fetch = (...args) => fetch(...args),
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

async function errorOf(response: Response): Promise<string | undefined> {
  const body: unknown = await response.json().catch(() => undefined);
  if (!isRecord(body)) return undefined;
  const error = body['error'];
  return typeof error === 'string' && error !== '' ? error : undefined;
}

async function projectsFieldOf(response: Response): Promise<boolean> {
  const body: unknown = await response
    .clone()
    .json()
    .catch(() => undefined);
  return isRecord(body) && body['field'] === 'projects';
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

async function createOutcome(response: Response): Promise<CreateTokenOutcome> {
  if (response.status === 201) {
    const token = createdOf(await response.json().catch(() => undefined));
    return token === undefined
      ? { status: 'failed', message: SERVER_UNREACHABLE, stored: true }
      : { status: 'created', token };
  }
  if (response.status === 503) {
    return { status: 'failed', message: DATABASE_UNREACHABLE };
  }
  const projects = await projectsFieldOf(response);
  const message = (await errorOf(response)) ?? SERVER_UNREACHABLE;
  if (response.status === 400 || response.status === 409) {
    return projects
      ? { status: 'invalid', message, field: 'projects' }
      : { status: 'invalid', message };
  }
  return { status: 'failed', message };
}

export function runnerTokenCreator(
  fetchImpl: typeof fetch = (...args) => fetch(...args),
): CreateRunnerToken {
  return async (name, projects) => {
    let response: Response;
    try {
      response = await fetchImpl(RUNNER_TOKENS_URL, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ name, projects }),
      });
    } catch {
      return { status: 'failed', message: SERVER_UNREACHABLE };
    }
    return createOutcome(response);
  };
}

export function runnerTokenRevoker(
  fetchImpl: typeof fetch = (...args) => fetch(...args),
): RevokeRunnerToken {
  return async (id) => {
    let response: Response;
    try {
      response = await fetchImpl(`${RUNNER_TOKENS_URL}/${String(id)}`, {
        method: 'DELETE',
      });
    } catch {
      return { status: 'failed', message: SERVER_UNREACHABLE };
    }
    if (response.status === 204 || response.status === 404) {
      return { status: 'removed' };
    }
    if (response.status === 503) {
      return { status: 'failed', message: DATABASE_UNREACHABLE };
    }
    return {
      status: 'failed',
      message: (await errorOf(response)) ?? SERVER_UNREACHABLE,
    };
  };
}
