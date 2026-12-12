import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  type FakeWebhook,
  controlledSender,
  fakeWebhook,
  held,
  status,
} from '../test/fake-webhook.ts';
import {
  MAX_BODY_READ,
  REDIRECTED,
  TIMED_OUT,
  appVersion,
  defaultSender,
  send,
} from './send.ts';

let hook: FakeWebhook;

beforeEach(async () => {
  hook = await fakeWebhook();
});

afterEach(async () => {
  await hook.close();
});

describe('send', () => {
  it('posts JSON with the user agent and succeeds on any 2xx', async () => {
    hook.replies.push(status(204));
    const sender = controlledSender();

    expect(await send(sender, hook.url(), '{"text":"hi"}')).toEqual({
      ok: true,
    });
    expect(hook.received).toMatchObject([
      {
        method: 'POST',
        path: '/hook/abcd1234',
        body: '{"text":"hi"}',
        headers: {
          'content-type': 'application/json',
          'user-agent': 'FactoryDeck/9.9.9',
        },
      },
    ]);
  });

  it('names the version of the root package.json in the default user agent', () => {
    expect(appVersion()).toMatch(/^\d+\.\d+\.\d+/);
    expect(defaultSender('1.2.3').userAgent).toBe('FactoryDeck/1.2.3');
  });

  it('retries a 5xx, with the first line of the body trimmed to 100 characters', async () => {
    hook.replies.push(status(503, `  ${'x'.repeat(120)}  \nsecond line`));
    expect(await send(controlledSender(), hook.url(), '{}')).toEqual({
      ok: false,
      error: `HTTP 503: ${'x'.repeat(100)}`,
      retry: true,
    });
  });

  it('fails without retry on another answer, naming only the status for an empty body', async () => {
    hook.replies.push(status(404));
    expect(await send(controlledSender(), hook.url(), '{}')).toEqual({
      ok: false,
      error: 'HTTP 404',
      retry: false,
    });
  });

  it('never follows a redirect', async () => {
    hook.replies.push(status(302, '', { location: hook.url('/elsewhere') }));
    expect(await send(controlledSender(), hook.url(), '{}')).toEqual({
      ok: false,
      error: REDIRECTED,
      retry: false,
    });
    expect(hook.received).toHaveLength(1);
  });

  it.each([
    ['1', 1],
    ['300', 300],
  ])('reads a Retry-After of %s on a 429', async (value, seconds) => {
    hook.replies.push(status(429, 'slow down', { 'retry-after': value }));
    expect(await send(controlledSender(), hook.url(), '{}')).toEqual({
      ok: false,
      error: 'HTTP 429: slow down',
      retry: true,
      retryAfterSeconds: seconds,
    });
  });

  it.each(['0', '301', '1.5', 'Wed, 21 Oct 2026 07:28:00 GMT', ''])(
    'keeps the schedule for a Retry-After of %j',
    async (value) => {
      hook.replies.push(status(429, '', { 'retry-after': value }));
      expect(await send(controlledSender(), hook.url(), '{}')).toEqual({
        ok: false,
        error: 'HTTP 429',
        retry: true,
      });
    },
  );

  it('reads Retry-After on a 429 only', async () => {
    hook.replies.push(status(503, '', { 'retry-after': '5' }));
    expect(await send(controlledSender(), hook.url(), '{}')).toEqual({
      ok: false,
      error: 'HTTP 503',
      retry: true,
    });
  });

  it('times out when the time-out signal fires before the answer', async () => {
    const gate = held();
    hook.replies.push(gate.reply);
    const sender = controlledSender();
    const sent = send(sender, hook.url(), '{}');
    await hook.next();
    sender.timeOut();

    expect(await sent).toEqual({ ok: false, error: TIMED_OUT, retry: true });
    gate.release(status(200));
  });

  it('reports a connection failure by its code, never with the URL', async () => {
    const url = hook.url('/secret-path-token');
    await hook.close();
    const result = await send(controlledSender(), url, '{}');

    expect(result).toEqual({
      ok: false,
      error: 'Could not connect: ECONNREFUSED',
      retry: true,
    });
  });

  it('keeps the URL out of an error even when the answer quotes it', async () => {
    const url = hook.url('/secret-path-token');
    hook.replies.push(status(400, `bad hook ${url}`));
    const result = await send(controlledSender(), url, '{}');

    expect(result.ok).toBe(false);
    expect(JSON.stringify(result)).not.toContain('secret-path-token');
  });

  it('removes a quoted URL before cutting the line, so no part of a long URL stays', async () => {
    const token = 'T'.repeat(90);
    const url = hook.url(`/api/webhooks/123/${token}`);
    hook.replies.push(
      status(400, `${'x'.repeat(60)} ${url} ${'y'.repeat(60)}`),
    );
    const result = await send(controlledSender(), url, '{}');

    expect(result).toEqual({
      ok: false,
      error: `HTTP 400: ${'x'.repeat(60)} … ${'y'.repeat(37)}`,
      retry: false,
    });
  });

  it('reads only the start of an error body that never ends', async () => {
    hook.replies.push((response) => {
      response.writeHead(500);
      response.write(`${'z'.repeat(MAX_BODY_READ + 10)}`);
    });

    expect(await send(controlledSender(), hook.url(), '{}')).toEqual({
      ok: false,
      error: `HTTP 500: ${'z'.repeat(100)}`,
      retry: true,
    });
  });
});
