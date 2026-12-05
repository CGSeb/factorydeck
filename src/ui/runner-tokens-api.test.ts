import { describe, expect, it } from 'vitest';
import { DATABASE_UNREACHABLE, SERVER_UNREACHABLE } from './auth-api.ts';
import {
  runnerTokenCreator,
  runnerTokenRevoker,
  runnerTokensLoader,
} from './runner-tokens-api.ts';
import { STORY_TOKEN, someTokens } from './runner-tokens-fixtures.ts';
import { envLines, revokeText, tokenAccount } from './runner-tokens-view.ts';

function answering(status: number, body?: unknown) {
  const calls: { path: string; method: string; body: unknown }[] = [];
  const fetchImpl: typeof fetch = (input, init) => {
    calls.push({
      path: typeof input === 'string' ? input : '',
      method: init?.method ?? 'GET',
      body: init?.body,
    });
    return Promise.resolve(
      new Response(body === undefined ? null : JSON.stringify(body), {
        status,
      }),
    );
  };
  return { fetchImpl, calls };
}

function failing(): typeof fetch {
  return () => Promise.reject(new TypeError('offline'));
}

describe('runnerTokensLoader', () => {
  it('reads the tokens in their order', async () => {
    const { fetchImpl, calls } = answering(200, {
      status: 'ok',
      tokens: someTokens,
    });
    expect(await runnerTokensLoader(fetchImpl)()).toEqual({
      status: 'ok',
      tokens: someTokens,
    });
    expect(calls.map(({ path, method }) => [path, method])).toEqual([
      ['/api/runner-tokens', 'GET'],
    ]);
  });

  it('reads an unreachable database and a refusal', async () => {
    const unreachable = answering(503, {
      status: 'unreachable',
      refreshSeconds: 10,
    });
    expect(await runnerTokensLoader(unreachable.fetchImpl)()).toEqual({
      status: 'unreachable',
    });
    const refused = answering(403, { error: 'Managers only' });
    expect(await runnerTokensLoader(refused.fetchImpl)()).toEqual({
      status: 'forbidden',
    });
  });

  it('gives nothing without an answer or with a body it cannot read', async () => {
    expect(await runnerTokensLoader(failing())()).toBeUndefined();
    const bad = answering(200, {
      status: 'ok',
      tokens: [{ ...someTokens[0], lastUsedAt: 5 }],
    });
    expect(await runnerTokensLoader(bad.fetchImpl)()).toBeUndefined();
    expect(
      await runnerTokensLoader(answering(500).fetchImpl)(),
    ).toBeUndefined();
  });
});

describe('runnerTokenCreator', () => {
  it('sends the name and reads the token', async () => {
    const { fetchImpl, calls } = answering(201, {
      id: 9,
      name: 'fleet',
      token: STORY_TOKEN,
    });
    expect(await runnerTokenCreator(fetchImpl)('fleet', 'all')).toEqual({
      status: 'created',
      token: { id: 9, name: 'fleet', token: STORY_TOKEN },
    });
    expect(calls).toEqual([
      {
        path: '/api/runner-tokens',
        method: 'POST',
        body: JSON.stringify({ name: 'fleet', projects: 'all' }),
      },
    ]);
  });

  it('marks an unreadable 201 as stored', async () => {
    const { fetchImpl } = answering(201, { id: 9 });
    expect(await runnerTokenCreator(fetchImpl)('fleet', 'all')).toEqual({
      status: 'failed',
      message: SERVER_UNREACHABLE,
      stored: true,
    });
  });

  it('puts a 400 or 409 under the field', async () => {
    for (const [status, error] of [
      [400, 'Name must be 1 to 60 characters'],
      [409, 'A token named fleet already exists'],
    ] as const) {
      const { fetchImpl } = answering(status, { error, field: 'name' });
      expect(await runnerTokenCreator(fetchImpl)('fleet', 'all')).toEqual({
        status: 'invalid',
        message: error,
      });
    }
  });

  it('puts a 400 on projects under the choice', async () => {
    const { fetchImpl } = answering(400, {
      error: 'Unknown project 7',
      field: 'projects',
    });
    expect(await runnerTokenCreator(fetchImpl)('fleet', [7])).toEqual({
      status: 'invalid',
      message: 'Unknown project 7',
      field: 'projects',
    });
  });

  it('sends a selection', async () => {
    const { fetchImpl, calls } = answering(201, {
      id: 9,
      name: 'fleet',
      token: STORY_TOKEN,
    });
    await runnerTokenCreator(fetchImpl)('fleet', [1, 2]);
    expect(calls[0]?.body).toBe(
      JSON.stringify({ name: 'fleet', projects: [1, 2] }),
    );
  });

  it('puts the other refusals under the buttons', async () => {
    const refused = answering(403, { error: 'Managers only' });
    expect(await runnerTokenCreator(refused.fetchImpl)('fleet', 'all')).toEqual(
      {
        status: 'failed',
        message: 'Managers only',
      },
    );
    const unreachable = answering(503, { status: 'unreachable' });
    expect(
      await runnerTokenCreator(unreachable.fetchImpl)('fleet', 'all'),
    ).toEqual({
      status: 'failed',
      message: DATABASE_UNREACHABLE,
    });
    expect(await runnerTokenCreator(failing())('fleet', 'all')).toEqual({
      status: 'failed',
      message: SERVER_UNREACHABLE,
    });
  });
});

describe('runnerTokenRevoker', () => {
  it('treats 204 and 404 as revoked', async () => {
    for (const status of [204, 404]) {
      const { fetchImpl, calls } = answering(status);
      expect(await runnerTokenRevoker(fetchImpl)(3)).toEqual({
        status: 'removed',
      });
      expect(calls.map(({ path, method }) => [path, method])).toEqual([
        ['/api/runner-tokens/3', 'DELETE'],
      ]);
    }
  });

  it('gives the reason of any other answer', async () => {
    const refused = answering(403, { error: 'Managers only' });
    expect(await runnerTokenRevoker(refused.fetchImpl)(3)).toEqual({
      status: 'failed',
      message: 'Managers only',
    });
    expect(await runnerTokenRevoker(answering(503).fetchImpl)(3)).toEqual({
      status: 'failed',
      message: DATABASE_UNREACHABLE,
    });
    expect(await runnerTokenRevoker(failing())(3)).toEqual({
      status: 'failed',
      message: SERVER_UNREACHABLE,
    });
  });
});

describe('runner token texts', () => {
  it('writes the .env lines', () => {
    expect(envLines('https://deck.example.test', 'fdr_x')).toBe(
      'FACTORYDECK_URL=https://deck.example.test\nFACTORYDECK_RUNNER_TOKEN=fdr_x',
    );
  });

  it('counts the runners online as a plain number', () => {
    expect(revokeText(0)).toBe(
      'Every runner that uses it stops: 0 online now.',
    );
    expect(revokeText(1200)).toBe(
      'Every runner that uses it stops: 1200 online now.',
    );
  });

  it('names the token of a runner', () => {
    expect(tokenAccount({ name: 'Ada' }, null)).toBe('Ada');
    expect(tokenAccount({ name: 'Ada' }, { name: 'fleet' })).toBe(
      'fleet (token)',
    );
  });
});
