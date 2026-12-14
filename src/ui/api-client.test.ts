import { describe, expect, it, vi } from 'vitest';
import {
  DATABASE_UNREACHABLE,
  OFFLINE,
  REFUSED_RETRY_SECONDS,
  SERVER_UNREACHABLE,
  errorOf,
  failureOf,
  fetchAdminView,
  isRecord,
  refusedOn403,
  send,
  unreachableOf,
} from './api-client.ts';

function answering(status: number, body?: unknown): typeof fetch {
  return vi.fn<typeof fetch>(() =>
    Promise.resolve(
      new Response(body === undefined ? null : JSON.stringify(body), {
        status,
      }),
    ),
  );
}

const offline: typeof fetch = () => Promise.reject(new TypeError('offline'));

describe('isRecord', () => {
  it('accepts plain objects only', () => {
    expect(isRecord({ a: 1 })).toBe(true);
    expect(isRecord([])).toBe(false);
    expect(isRecord(null)).toBe(false);
    expect(isRecord('text')).toBe(false);
  });
});

describe('send', () => {
  it('sends a bare GET with the url alone', async () => {
    const fetchImpl = answering(200, { ok: true });
    expect(await send(fetchImpl, '/api/things')).toEqual({
      status: 200,
      body: { ok: true },
    });
    expect(fetchImpl).toHaveBeenCalledWith('/api/things');
  });

  it('sends a method without a body', async () => {
    const fetchImpl = answering(204);
    expect(
      await send(fetchImpl, '/api/things/1', { method: 'DELETE' }),
    ).toEqual({ status: 204, body: undefined });
    expect(fetchImpl).toHaveBeenCalledWith('/api/things/1', {
      method: 'DELETE',
    });
  });

  it('sends a JSON body with its content type', async () => {
    const fetchImpl = answering(201, { id: 1 });
    await send(fetchImpl, '/api/things', {
      method: 'POST',
      json: { name: 'a' },
    });
    expect(fetchImpl).toHaveBeenCalledWith('/api/things', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: '{"name":"a"}',
    });
  });

  it('reads a body that is not JSON as undefined', async () => {
    const fetchImpl: typeof fetch = () =>
      Promise.resolve(new Response('<html>', { status: 502 }));
    expect(await send(fetchImpl, '/api/things')).toEqual({
      status: 502,
      body: undefined,
    });
  });

  it('answers offline when the request fails', async () => {
    expect(await send(offline, '/api/things')).toBe(OFFLINE);
  });
});

describe('errorOf', () => {
  it('reads a non-empty error text', () => {
    expect(errorOf({ error: 'Name taken' })).toBe('Name taken');
    expect(errorOf({ error: '' })).toBeUndefined();
    expect(errorOf({ error: 3 })).toBeUndefined();
    expect(errorOf(undefined)).toBeUndefined();
  });
});

describe('failures', () => {
  it('names the database on a 503 and the server otherwise', () => {
    expect(unreachableOf(503)).toBe(DATABASE_UNREACHABLE);
    expect(unreachableOf(500)).toBe(SERVER_UNREACHABLE);
  });

  it('prefers the database message, then the body error', () => {
    expect(failureOf({ status: 503, body: { error: 'x' } })).toEqual({
      status: 'failed',
      message: DATABASE_UNREACHABLE,
    });
    expect(failureOf({ status: 400, body: { error: 'Bad name' } })).toEqual({
      status: 'failed',
      message: 'Bad name',
    });
    expect(failureOf({ status: 500, body: undefined })).toEqual({
      status: 'failed',
      message: SERVER_UNREACHABLE,
    });
  });

  it('refuses a 403 only', () => {
    expect(refusedOn403(403)).toEqual({
      status: 'refused',
      refreshSeconds: REFUSED_RETRY_SECONDS,
    });
    expect(refusedOn403(200)).toBeUndefined();
  });
});

describe('fetchAdminView', () => {
  const parseOk = (body: Record<string, unknown>, refreshSeconds: number) =>
    Array.isArray(body['items'])
      ? { status: 'ok' as const, refreshSeconds, items: body['items'] }
      : undefined;

  it('parses an ok body', async () => {
    const fetchImpl = answering(200, {
      status: 'ok',
      refreshSeconds: 30,
      items: [1],
    });
    expect(await fetchAdminView(fetchImpl, '/api/admin/x', parseOk)).toEqual({
      status: 'ok',
      refreshSeconds: 30,
      items: [1],
    });
  });

  it('answers unreachable on an unreachable body', async () => {
    const fetchImpl = answering(503, {
      status: 'unreachable',
      refreshSeconds: 5,
    });
    expect(await fetchAdminView(fetchImpl, '/api/admin/x', parseOk)).toEqual({
      status: 'unreachable',
      refreshSeconds: 5,
    });
  });

  it('gives nothing on another status, a bad body or no server', async () => {
    expect(
      await fetchAdminView(answering(500, {}), '/api/admin/x', parseOk),
    ).toBeUndefined();
    expect(
      await fetchAdminView(
        answering(200, { status: 'ok', items: [] }),
        '/api/admin/x',
        parseOk,
      ),
    ).toBeUndefined();
    expect(
      await fetchAdminView(offline, '/api/admin/x', parseOk),
    ).toBeUndefined();
  });

  it('answers an early status before reading the body', async () => {
    expect(
      await fetchAdminView(answering(403), '/api/admin/x', parseOk, {
        early: refusedOn403,
      }),
    ).toEqual({ status: 'refused', refreshSeconds: REFUSED_RETRY_SECONDS });
  });
});
