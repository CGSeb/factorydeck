import { describe, expect, it } from 'vitest';
import { DATABASE_UNREACHABLE, SERVER_UNREACHABLE } from './auth-api.ts';
import {
  githubAppForgetter,
  githubAppLoader,
  githubAppStarter,
} from './github-app-api.ts';
import { appWithTwo, someApp } from './github-app-fixtures.ts';
import { returnLineOf } from './github-app-view.ts';

function answering(status: number, body?: unknown): typeof fetch {
  return () =>
    Promise.resolve(
      new Response(body === undefined ? null : JSON.stringify(body), {
        status,
        headers: { 'content-type': 'application/json' },
      }),
    );
}

function recording(status: number, body?: unknown) {
  const calls: { url: string; init: RequestInit | undefined }[] = [];
  const fetchImpl: typeof fetch = (input, init) => {
    const url =
      typeof input === 'string'
        ? input
        : input instanceof URL
          ? input.href
          : input.url;
    calls.push({ url, init });
    return answering(status, body)(input, init);
  };
  return { calls, fetchImpl };
}

const failing: typeof fetch = () => Promise.reject(new Error('offline'));

describe('githubAppLoader', () => {
  it('reads no app, an app and its installations', async () => {
    const none = {
      status: 'ok',
      refreshSeconds: 30,
      secretKey: false,
      app: null,
    };
    await expect(githubAppLoader(answering(200, none))()).resolves.toEqual(
      none,
    );
    const one = { ...none, secretKey: true, app: appWithTwo };
    await expect(githubAppLoader(answering(200, one))()).resolves.toEqual(one);
    const failed = {
      ...one,
      app: {
        ...someApp,
        installations: null,
        installationsError: 'Could not reach github.com',
      },
    };
    await expect(githubAppLoader(answering(200, failed))()).resolves.toEqual(
      failed,
    );
  });

  it('reads an installation with no account', async () => {
    const [installation] = someApp.installations ?? [];
    const body = {
      status: 'ok',
      refreshSeconds: 30,
      secretKey: true,
      app: { ...someApp, installations: [{ ...installation, account: null }] },
    };
    await expect(githubAppLoader(answering(200, body))()).resolves.toEqual(
      body,
    );
  });

  it('reads the unreachable database of a 503', async () => {
    await expect(
      githubAppLoader(
        answering(503, { status: 'unreachable', refreshSeconds: 30 }),
      )(),
    ).resolves.toEqual({ status: 'unreachable', refreshSeconds: 30 });
  });

  it('keeps the last data on a 401, a network error or a malformed answer', async () => {
    await expect(
      githubAppLoader(answering(401, { error: 'Sign in' }))(),
    ).resolves.toBeUndefined();
    await expect(githubAppLoader(failing)()).resolves.toBeUndefined();
    await expect(githubAppLoader(answering(200))()).resolves.toBeUndefined();
    await expect(
      githubAppLoader(
        answering(200, {
          status: 'ok',
          refreshSeconds: 30,
          app: { name: 'x' },
        }),
      )(),
    ).resolves.toBeUndefined();
    await expect(
      githubAppLoader(
        answering(200, {
          status: 'ok',
          refreshSeconds: 30,
          app: { ...someApp, installations: [{ id: 1 }] },
        }),
      )(),
    ).resolves.toBeUndefined();
    await expect(
      githubAppLoader(answering(200, { status: 'ok', app: null }))(),
    ).resolves.toBeUndefined();
  });
});

describe('githubAppStarter', () => {
  it('sends the organization as typed and reads the form to post', async () => {
    const { calls, fetchImpl } = recording(200, {
      action: 'https://github.com/settings/apps/new?state=s',
      manifest: '{"name":"x"}',
    });
    await expect(githubAppStarter(fetchImpl)(' example-org ')).resolves.toEqual(
      {
        status: 'ready',
        action: 'https://github.com/settings/apps/new?state=s',
        manifest: '{"name":"x"}',
      },
    );
    expect(calls).toEqual([
      {
        url: '/api/admin/github-app/manifest',
        init: expect.objectContaining({
          method: 'POST',
          body: JSON.stringify({ owner: ' example-org ' }),
        }) as RequestInit,
      },
    ]);
  });

  it('tells each refusal apart', async () => {
    await expect(
      githubAppStarter(answering(400, { error: 'Bad owner', field: 'owner' }))(
        '',
      ),
    ).resolves.toEqual({ status: 'invalid', message: 'Bad owner' });
    await expect(
      githubAppStarter(
        answering(409, { error: 'A GitHub App is already connected' }),
      )(''),
    ).resolves.toEqual({ status: 'exists' });
    await expect(
      githubAppStarter(
        answering(503, { error: 'No secret key: set FACTORYDECK_SECRET_KEY' }),
      )(''),
    ).resolves.toEqual({ status: 'no-key' });
    await expect(
      githubAppStarter(
        answering(503, { status: 'unreachable', refreshSeconds: 30 }),
      )(''),
    ).resolves.toEqual({ status: 'failed', message: DATABASE_UNREACHABLE });
  });

  it('reads any other answer as the server out of reach', async () => {
    for (const fetchImpl of [
      failing,
      answering(401, { error: 'Sign in' }),
      answering(403, { error: 'Managers only' }),
      answering(400),
      answering(500),
      answering(200, { action: '', manifest: '{}' }),
      answering(200, { manifest: '{}' }),
    ]) {
      await expect(githubAppStarter(fetchImpl)('')).resolves.toEqual({
        status: 'failed',
        message: SERVER_UNREACHABLE,
      });
    }
  });
});

describe('githubAppForgetter', () => {
  it('forgets on a 204', async () => {
    const { calls, fetchImpl } = recording(204);
    await expect(githubAppForgetter(fetchImpl)()).resolves.toEqual({
      status: 'removed',
    });
    expect(calls.map(({ url, init }) => [url, init?.method])).toEqual([
      ['/api/admin/github-app', 'DELETE'],
    ]);
  });

  it('reads a 503 as the database and anything else as the server', async () => {
    await expect(githubAppForgetter(answering(503))()).resolves.toEqual({
      status: 'failed',
      message: DATABASE_UNREACHABLE,
    });
    await expect(githubAppForgetter(failing)()).resolves.toEqual({
      status: 'failed',
      message: SERVER_UNREACHABLE,
    });
    await expect(githubAppForgetter(answering(401))()).resolves.toEqual({
      status: 'failed',
      message: SERVER_UNREACHABLE,
    });
  });
});

describe('returnLineOf', () => {
  it('reads each result of the callback and nothing else', () => {
    expect(returnLineOf('created')?.tone).toBe('success');
    for (const result of ['expired', 'exists', 'refused', 'unreachable']) {
      expect(returnLineOf(result)?.tone).toBe('error');
    }
    expect(returnLineOf('no-secret-key')?.sameAs).toBe('no-key');
    expect(returnLineOf('database')?.sameAs).toBe('unreachable');
    for (const other of [undefined, '', 'Created', 'toString', '__proto__']) {
      expect(returnLineOf(other)).toBeUndefined();
    }
  });
});
