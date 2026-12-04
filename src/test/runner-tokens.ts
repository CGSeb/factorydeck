import type { Answer } from './jobs.ts';
import { type RunnerRunsTest, runnerRunsTest } from './runner-runs.ts';
import { BEAT, HEARTBEAT_PATH } from './runner-heartbeat.ts';

export const TOKENS = '/api/runner-tokens';
export const RUNNER_HEADER = 'x-factorydeck-runner';

export interface TokenRequest {
  method?: string;
  body?: unknown;
  cookie?: string | null;
  headers?: Record<string, string>;
}

export interface RunnerTokenTest extends RunnerRunsTest {
  request: (path: string, options?: TokenRequest) => Promise<Answer>;
  createToken: (
    name: string,
    cookie?: string,
  ) => Promise<{ id: number; token: string }>;
  withToken: (
    token: string,
    path: string,
    options?: { method?: string; body?: unknown; runner?: string },
  ) => Promise<Answer>;
  tokenRunner: (
    token: string,
    name: string,
    beat?: Record<string, unknown>,
  ) => Promise<{ instance: string; runnerId: number }>;
}

async function answered(response: Response): Promise<Answer> {
  const text = await response.text();
  return {
    status: response.status,
    body: text === '' ? null : (JSON.parse(text) as unknown),
  };
}

function numberField(body: unknown, key: string): number {
  if (typeof body !== 'object' || body === null) return 0;
  const value: unknown = Reflect.get(body, key);
  return typeof value === 'number' ? value : 0;
}

function textField(body: unknown, key: string): string {
  if (typeof body !== 'object' || body === null) return '';
  const value: unknown = Reflect.get(body, key);
  return typeof value === 'string' ? value : '';
}

function tokenRequest(base: RunnerRunsTest): RunnerTokenTest['request'] {
  return async (path, { method = 'GET', body, cookie, headers = {} } = {}) => {
    const sent: Record<string, string> = { ...headers };
    const sentCookie = cookie === undefined ? base.bob.cookie : cookie;
    if (sentCookie !== null) sent['cookie'] = sentCookie;
    if (body !== undefined) sent['content-type'] ??= 'application/json';
    return answered(
      await base.h.app().request(path, {
        method,
        headers: sent,
        ...(body === undefined
          ? {}
          : { body: typeof body === 'string' ? body : JSON.stringify(body) }),
      }),
    );
  };
}

export function runnerTokenTest(): RunnerTokenTest {
  const base = runnerRunsTest();
  let instances = 0;
  const request = tokenRequest(base);
  const withToken: RunnerTokenTest['withToken'] = (
    token,
    path,
    { method = 'POST', body, runner } = {},
  ) =>
    request(path, {
      method,
      body,
      cookie: null,
      headers: {
        authorization: `Bearer ${token}`,
        ...(runner === undefined ? {} : { [RUNNER_HEADER]: runner }),
      },
    });
  return Object.assign(base, {
    request,
    createToken: async (name: string, cookie?: string) => {
      const created = await request(TOKENS, {
        method: 'POST',
        body: { name },
        ...(cookie === undefined ? {} : { cookie }),
      });
      if (created.status !== 201) throw new Error('Token not created');
      return {
        id: numberField(created.body, 'id'),
        token: textField(created.body, 'token'),
      };
    },
    withToken,
    tokenRunner: async (
      token: string,
      name: string,
      beat: Record<string, unknown> = {},
    ) => {
      instances += 1;
      const instance = `token-runner-${String(instances).padStart(8, '0')}`;
      const answer = await withToken(token, HEARTBEAT_PATH, {
        runner: name,
        body: { ...BEAT, instance, ...beat },
      });
      if (answer.status !== 200) throw new Error('Heartbeat refused');
      return { instance, runnerId: numberField(answer.body, 'runnerId') };
    },
  });
}
