import { describe, expect, it } from 'vitest';
import { DATABASE_UNREACHABLE, SERVER_UNREACHABLE } from './auth-api.ts';
import {
  webhookRemover,
  webhookTester,
  webhooksLoader,
} from './webhooks-api.ts';
import { teamChannel, webhookList } from './webhooks-fixtures.ts';

function answering(status: number, body?: unknown) {
  const calls: { path: string; method: string }[] = [];
  const fetchImpl: typeof fetch = (input, init) => {
    calls.push({
      path: typeof input === 'string' ? input : '',
      method: init?.method ?? 'GET',
    });
    return Promise.resolve(
      new Response(
        body === undefined
          ? null
          : typeof body === 'string'
            ? body
            : JSON.stringify(body),
        { status },
      ),
    );
  };
  return { fetchImpl, calls };
}

const offline: typeof fetch = () => Promise.reject(new TypeError('offline'));

describe('webhooksLoader', () => {
  it('reads the webhooks of a project', async () => {
    const body = webhookList([teamChannel], { links: false });
    const { fetchImpl, calls } = answering(200, body);
    expect(await webhooksLoader(fetchImpl)(7)).toEqual(body);
    expect(calls).toEqual([
      { path: '/api/admin/projects/7/webhooks', method: 'GET' },
    ]);
  });

  it('reads a project that is gone', async () => {
    const { fetchImpl } = answering(404, { error: 'Not found' });
    expect(await webhooksLoader(fetchImpl)(7)).toEqual({ status: 'missing' });
  });

  it('reads an unreachable database', async () => {
    const { fetchImpl } = answering(503, {
      status: 'unreachable',
      refreshSeconds: 10,
    });
    expect(await webhooksLoader(fetchImpl)(7)).toEqual({
      status: 'failed',
      message: DATABASE_UNREACHABLE,
    });
  });

  it('names the error of any other answer', async () => {
    const { fetchImpl } = answering(500, { error: 'Boom' });
    expect(await webhooksLoader(fetchImpl)(7)).toEqual({
      status: 'failed',
      message: 'Could not load the webhooks: Boom',
    });
  });

  it('reads an answer without an error text, or a malformed list, as no answer', async () => {
    for (const [status, body] of [
      [500, '<html>'],
      [200, { status: 'ok', webhooks: [{ id: 'x' }] }],
      [502, undefined],
    ] as const) {
      const { fetchImpl } = answering(status, body);
      expect(await webhooksLoader(fetchImpl)(7)).toEqual({
        status: 'failed',
        message: SERVER_UNREACHABLE,
      });
    }
  });

  it('reads a server that does not answer', async () => {
    expect(await webhooksLoader(offline)(7)).toEqual({
      status: 'failed',
      message: SERVER_UNREACHABLE,
    });
  });
});

describe('webhookTester', () => {
  it('posts the test of a webhook and reads a success', async () => {
    const { fetchImpl, calls } = answering(200, { ok: true });
    expect(await webhookTester(fetchImpl)(7, 3)).toEqual({ status: 'sent' });
    expect(calls).toEqual([
      { path: '/api/admin/projects/7/webhooks/3/test', method: 'POST' },
    ]);
  });

  it('reads a delivery the channel refused', async () => {
    const { fetchImpl } = answering(200, { ok: false, error: 'HTTP 404' });
    expect(await webhookTester(fetchImpl)(7, 3)).toEqual({
      status: 'refused',
      error: 'HTTP 404',
    });
  });

  it('reads a removed webhook', async () => {
    const { fetchImpl } = answering(404, { error: 'Not found' });
    expect(await webhookTester(fetchImpl)(7, 3)).toEqual({ status: 'missing' });
  });

  it("shows the API's error, then the unreachable database", async () => {
    const keyMissing = answering(503, {
      error: 'No secret key: set FACTORYDECK_SECRET_KEY',
    });
    expect(await webhookTester(keyMissing.fetchImpl)(7, 3)).toEqual({
      status: 'failed',
      message: 'No secret key: set FACTORYDECK_SECRET_KEY',
    });
    const unreachable = answering(503, {
      status: 'unreachable',
      refreshSeconds: 10,
    });
    expect(await webhookTester(unreachable.fetchImpl)(7, 3)).toEqual({
      status: 'failed',
      message: DATABASE_UNREACHABLE,
    });
  });

  it('reads no answer, or a malformed one', async () => {
    expect(await webhookTester(offline)(7, 3)).toEqual({
      status: 'failed',
      message: SERVER_UNREACHABLE,
    });
    const malformed = answering(200, '<html>');
    expect(await webhookTester(malformed.fetchImpl)(7, 3)).toEqual({
      status: 'failed',
      message: SERVER_UNREACHABLE,
    });
  });
});

describe('webhookRemover', () => {
  it('deletes a webhook, and reads a 404 as removed', async () => {
    for (const status of [204, 404]) {
      const { fetchImpl, calls } = answering(status);
      expect(await webhookRemover(fetchImpl)(7, 3)).toEqual({
        status: 'removed',
      });
      expect(calls).toEqual([
        { path: '/api/admin/projects/7/webhooks/3', method: 'DELETE' },
      ]);
    }
  });

  it('reads an unreachable database, an error, and no answer', async () => {
    const unreachable = answering(503, { status: 'unreachable' });
    expect(await webhookRemover(unreachable.fetchImpl)(7, 3)).toEqual({
      status: 'failed',
      message: DATABASE_UNREACHABLE,
    });
    const refused = answering(400, { error: 'Bad request' });
    expect(await webhookRemover(refused.fetchImpl)(7, 3)).toEqual({
      status: 'failed',
      message: 'Bad request',
    });
    const empty = answering(500, '');
    expect(await webhookRemover(empty.fetchImpl)(7, 3)).toEqual({
      status: 'failed',
      message: SERVER_UNREACHABLE,
    });
    expect(await webhookRemover(offline)(7, 3)).toEqual({
      status: 'failed',
      message: SERVER_UNREACHABLE,
    });
  });
});
