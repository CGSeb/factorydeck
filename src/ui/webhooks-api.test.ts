import { describe, expect, it } from 'vitest';
import { DATABASE_UNREACHABLE, SERVER_UNREACHABLE } from './auth-api.ts';
import {
  webhookAdder,
  webhookEditor,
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

function capturing(status: number, body: unknown) {
  const sent: { path: string; method: string; body: unknown }[] = [];
  const fetchImpl: typeof fetch = (input, init) => {
    sent.push({
      path: typeof input === 'string' ? input : '',
      method: init?.method ?? 'GET',
      body: JSON.parse(typeof init?.body === 'string' ? init.body : 'null'),
    });
    return Promise.resolve(new Response(JSON.stringify(body), { status }));
  };
  return { fetchImpl, sent };
}

const input = {
  kind: 'slack',
  name: 'Team channel',
  url: 'https://hooks.slack.com/services/T0/B0/a1b2',
  events: ['job-failed', 'merged'],
  enabled: true,
} as const;

describe('webhookAdder', () => {
  it('posts the new webhook and reads the webhook the API answered', async () => {
    const { fetchImpl, sent } = capturing(201, teamChannel);
    expect(
      await webhookAdder(fetchImpl)(7, { ...input, events: [...input.events] }),
    ).toEqual({ status: 'saved', webhook: teamChannel });
    expect(sent).toEqual([
      { path: '/api/admin/projects/7/webhooks', method: 'POST', body: input },
    ]);
  });

  it('reads a refused field, a full project, a gone project and the secret key', async () => {
    const add = (status: number, body: unknown) =>
      webhookAdder(capturing(status, body).fetchImpl)(7, {
        ...input,
        events: [...input.events],
      });
    expect(
      await add(400, { error: 'Use an http:// or https:// URL', field: 'url' }),
    ).toEqual({
      status: 'invalid',
      field: 'url',
      message: 'Use an http:// or https:// URL',
    });
    expect(
      await add(409, { error: 'A project has at most 10 webhooks' }),
    ).toEqual({
      status: 'failed',
      message: 'A project has at most 10 webhooks',
    });
    expect(await add(404, { error: 'Not found' })).toEqual({
      status: 'missing',
    });
    expect(
      await add(503, { error: 'No secret key: set FACTORYDECK_SECRET_KEY' }),
    ).toEqual({
      status: 'failed',
      message: 'No secret key: set FACTORYDECK_SECRET_KEY',
    });
  });

  it('reads the unreachable database, an unknown field, no answer and a malformed webhook', async () => {
    const add = (status: number, body: unknown) =>
      webhookAdder(capturing(status, body).fetchImpl)(7, {
        ...input,
        events: [...input.events],
      });
    expect(
      await add(503, { status: 'unreachable', refreshSeconds: 60 }),
    ).toEqual({ status: 'failed', message: DATABASE_UNREACHABLE });
    expect(await add(400, { error: 'Bad', field: 'colour' })).toEqual({
      status: 'failed',
      message: 'Bad',
    });
    expect(await add(500, null)).toEqual({
      status: 'failed',
      message: SERVER_UNREACHABLE,
    });
    expect(await add(201, { id: 1 })).toEqual({
      status: 'failed',
      message: SERVER_UNREACHABLE,
    });
    expect(
      await webhookAdder(offline)(7, { ...input, events: [...input.events] }),
    ).toEqual({ status: 'failed', message: SERVER_UNREACHABLE });
  });
});

describe('webhookEditor', () => {
  it('patches only the fields it is given', async () => {
    const renamed = { ...teamChannel, name: 'Team room' };
    const { fetchImpl, sent } = capturing(200, renamed);
    expect(await webhookEditor(fetchImpl)(7, 1, { name: 'Team room' })).toEqual(
      { status: 'saved', webhook: renamed },
    );
    expect(sent).toEqual([
      {
        path: '/api/admin/projects/7/webhooks/1',
        method: 'PATCH',
        body: { name: 'Team room' },
      },
    ]);
  });

  it('reads a removed webhook and a refused field', async () => {
    const gone = capturing(404, { error: 'Not found' });
    expect(
      await webhookEditor(gone.fetchImpl)(7, 1, { enabled: false }),
    ).toEqual({ status: 'missing' });
    const refused = capturing(400, {
      error: 'Choose at least one event',
      field: 'events',
    });
    expect(
      await webhookEditor(refused.fetchImpl)(7, 1, { events: [] }),
    ).toEqual({
      status: 'invalid',
      field: 'events',
      message: 'Choose at least one event',
    });
  });
});
