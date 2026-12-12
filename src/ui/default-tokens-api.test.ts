import { describe, expect, it } from 'vitest';
import { DATABASE_UNREACHABLE, SERVER_UNREACHABLE } from './auth-api.ts';
import {
  defaultTokenRemover,
  defaultTokenSaver,
  defaultTokensLoader,
} from './default-tokens-api.ts';

function answering(status: number, body?: unknown): typeof fetch {
  return () =>
    Promise.resolve(
      new Response(body === undefined ? null : JSON.stringify(body), {
        status,
        headers: { 'content-type': 'application/json' },
      }),
    );
}

const failing: typeof fetch = () => Promise.reject(new Error('offline'));

const github = {
  host: 'github.com',
  gitHost: 'github',
  tokenSet: true,
  tokenSetAt: '2026-02-03T10:00:00Z',
  tokenSetBy: { name: 'Ada' },
  projects: 2,
};

const gitlab = {
  host: 'gitlab.com',
  gitHost: 'gitlab',
  tokenSet: false,
  tokenSetAt: null,
  tokenSetBy: null,
  projects: 0,
};

describe('defaultTokensLoader', () => {
  it('reads both hosts, in the order of the answer', async () => {
    await expect(
      defaultTokensLoader(
        answering(200, {
          status: 'ok',
          refreshSeconds: 30,
          secretKey: true,
          tokens: [github, gitlab],
        }),
      )(),
    ).resolves.toEqual({
      status: 'ok',
      refreshSeconds: 30,
      secretKey: true,
      tokens: [github, gitlab],
    });
  });

  it('reads the unreachable database of a 503', async () => {
    await expect(
      defaultTokensLoader(
        answering(503, { status: 'unreachable', refreshSeconds: 10 }),
      )(),
    ).resolves.toEqual({ status: 'unreachable', refreshSeconds: 10 });
  });

  it('keeps the last data on a 401, a 403, a network error or a malformed body', async () => {
    await expect(defaultTokensLoader(answering(401))()).resolves.toBe(
      undefined,
    );
    await expect(defaultTokensLoader(answering(403))()).resolves.toBe(
      undefined,
    );
    await expect(defaultTokensLoader(failing)()).resolves.toBe(undefined);
    await expect(
      defaultTokensLoader(
        answering(200, {
          status: 'ok',
          refreshSeconds: 30,
          secretKey: true,
          tokens: [{ ...github, host: 'example.test' }],
        }),
      )(),
    ).resolves.toBe(undefined);
  });
});

describe('defaultTokenSaver', () => {
  it('reads writeAccess apart from the token it gives back', async () => {
    for (const [writeAccess, read] of [
      ['no', 'no'],
      ['yes', 'yes'],
      ['maybe', 'unknown'],
      [undefined, 'unknown'],
    ] as const) {
      await expect(
        defaultTokenSaver(answering(200, { ...github, writeAccess }))(
          'github.com',
          'ghp_example',
        ),
      ).resolves.toEqual({ status: 'saved', token: github, writeAccess: read });
    }
  });

  it('sends the token with PUT to the host', async () => {
    const calls: [string, RequestInit | undefined][] = [];
    const fetchImpl: typeof fetch = (input, init) => {
      calls.push([
        input instanceof Request ? input.url : input.toString(),
        init,
      ]);
      return answering(200, github)(input, init);
    };
    await expect(
      defaultTokenSaver(fetchImpl)('github.com', 'ghp_example'),
    ).resolves.toEqual({
      status: 'saved',
      token: github,
      writeAccess: 'unknown',
    });
    const [url, init] = calls[0] ?? [];
    expect(url).toBe('/api/admin/git-host-tokens/github.com');
    expect(init?.method).toBe('PUT');
    expect(init?.body).toBe(JSON.stringify({ token: 'ghp_example' }));
  });

  it('reads a refused check or token as a field error', async () => {
    await expect(
      defaultTokenSaver(answering(422, { error: 'Bad token', field: 'token' }))(
        'github.com',
        't',
      ),
    ).resolves.toEqual({ status: 'invalid', message: 'Bad token' });
    await expect(
      defaultTokenSaver(
        answering(400, { error: 'Token is required', field: 'token' }),
      )('github.com', 't'),
    ).resolves.toEqual({ status: 'invalid', message: 'Token is required' });
  });

  it('tells the missing secret key, the missing CLI and the database apart', async () => {
    await expect(
      defaultTokenSaver(
        answering(503, { error: 'No secret key: set FACTORYDECK_SECRET_KEY' }),
      )('github.com', 't'),
    ).resolves.toEqual({
      status: 'no-key',
      message: 'No secret key: set FACTORYDECK_SECRET_KEY',
    });
    await expect(
      defaultTokenSaver(
        answering(503, { error: 'gh not found on the server' }),
      )('github.com', 't'),
    ).resolves.toEqual({
      status: 'failed',
      message: 'gh not found on the server',
    });
    await expect(
      defaultTokenSaver(
        answering(503, { status: 'unreachable', refreshSeconds: 10 }),
      )('github.com', 't'),
    ).resolves.toEqual({ status: 'failed', message: DATABASE_UNREACHABLE });
  });

  it('reads a 401, a network error or a bad answer as the server out of reach', async () => {
    for (const fetchImpl of [
      answering(401, { error: 'Sign in' }),
      failing,
      answering(200, { tokenSet: true }),
      answering(500),
    ]) {
      await expect(
        defaultTokenSaver(fetchImpl)('github.com', 't'),
      ).resolves.toEqual({ status: 'failed', message: SERVER_UNREACHABLE });
    }
  });

  it("shows the API's message of another refusal", async () => {
    await expect(
      defaultTokenSaver(answering(403, { error: 'Managers only' }))(
        'gitlab.com',
        't',
      ),
    ).resolves.toEqual({ status: 'failed', message: 'Managers only' });
    await expect(
      defaultTokenSaver(answering(404, { error: 'Not found' }))(
        'gitlab.com',
        't',
      ),
    ).resolves.toEqual({ status: 'failed', message: 'Not found' });
  });
});

describe('defaultTokenRemover', () => {
  it('sends DELETE to the host and reads a 204', async () => {
    const calls: [string, RequestInit | undefined][] = [];
    const fetchImpl: typeof fetch = (input, init) => {
      calls.push([
        input instanceof Request ? input.url : input.toString(),
        init,
      ]);
      return answering(204)(input, init);
    };
    await expect(defaultTokenRemover(fetchImpl)('gitlab.com')).resolves.toEqual(
      { status: 'removed' },
    );
    expect(calls[0]?.[0]).toBe('/api/admin/git-host-tokens/gitlab.com');
    expect(calls[0]?.[1]?.method).toBe('DELETE');
  });

  it('reads a 503 as the database, anything else as the server', async () => {
    await expect(
      defaultTokenRemover(answering(503))('github.com'),
    ).resolves.toEqual({ status: 'failed', message: DATABASE_UNREACHABLE });
    for (const fetchImpl of [answering(401), answering(403), failing]) {
      await expect(
        defaultTokenRemover(fetchImpl)('github.com'),
      ).resolves.toEqual({ status: 'failed', message: SERVER_UNREACHABLE });
    }
  });
});
