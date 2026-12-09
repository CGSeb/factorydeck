import { describe, expect, it } from 'vitest';
import { DATABASE_UNREACHABLE, SERVER_UNREACHABLE } from './auth-api.ts';
import { REFUSED_RETRY_SECONDS } from './team-api.ts';
import { TRACKERS_URL, trackerAdder, trackersLoader } from './trackers-api.ts';
import {
  JIRA_INPUT,
  LINEAR_INPUT,
  addedConnection,
  addedJiraConnection,
  someConnections,
} from './trackers-fixtures.ts';

function answering(status: number, body: unknown): typeof fetch {
  return () =>
    Promise.resolve(
      new Response(JSON.stringify(body), {
        status,
        headers: { 'content-type': 'application/json' },
      }),
    );
}

const failing: typeof fetch = () => Promise.reject(new Error('offline'));

const input = LINEAR_INPUT;

function posting(answer: unknown): {
  calls: [string, RequestInit | undefined][];
  fetchImpl: typeof fetch;
} {
  const calls: [string, RequestInit | undefined][] = [];
  return {
    calls,
    fetchImpl: (url, init) => {
      calls.push([url instanceof Request ? url.url : url.toString(), init]);
      return answering(201, answer)(url, init);
    },
  };
}

function sentBody(calls: [string, RequestInit | undefined][]): unknown {
  const body = calls[0]?.[1]?.body;
  return JSON.parse(typeof body === 'string' ? body : '');
}

describe('trackersLoader', () => {
  it('reads the connections and whether the secret key is set', async () => {
    const body = {
      status: 'ok',
      refreshSeconds: 10,
      secretKey: false,
      connections: someConnections,
    };
    await expect(trackersLoader(answering(200, body))()).resolves.toEqual(body);
  });

  it('reads an unreachable database', async () => {
    await expect(
      trackersLoader(
        answering(503, { status: 'unreachable', refreshSeconds: 7 }),
      )(),
    ).resolves.toEqual({ status: 'unreachable', refreshSeconds: 7 });
  });

  it('reads a developer refused', async () => {
    await expect(
      trackersLoader(answering(403, { error: 'Managers only' }))(),
    ).resolves.toEqual({
      status: 'refused',
      refreshSeconds: REFUSED_RETRY_SECONDS,
    });
  });

  it.each([
    ['a 401', answering(401, { error: 'Unauthorized' })],
    ['a 500', answering(500, { status: 'ok', refreshSeconds: 10 })],
    ['a network error', failing],
    ['a body that is not JSON', () => Promise.resolve(new Response('<html>'))],
    ['no refreshSeconds', answering(200, { status: 'ok', connections: [] })],
    [
      'a malformed connection',
      answering(200, {
        status: 'ok',
        refreshSeconds: 10,
        secretKey: true,
        connections: [{ ...addedConnection, kind: 'github' }],
      }),
    ],
    ['a 503 of another kind', answering(503, { refreshSeconds: 10 })],
  ])('keeps the last data on %s', async (_, fetchImpl) => {
    await expect(trackersLoader(fetchImpl)()).resolves.toBeUndefined();
  });
});

describe('trackerAdder', () => {
  it('posts a Linear connection and reads the one created', async () => {
    const calls: [string, RequestInit | undefined][] = [];
    const add = trackerAdder((url, init) => {
      calls.push([url instanceof Request ? url.url : url.toString(), init]);
      return answering(201, addedConnection)(url, init);
    });
    await expect(add(input)).resolves.toEqual({
      status: 'added',
      connection: addedConnection,
    });
    expect(calls).toHaveLength(1);
    expect(calls[0]?.[0]).toBe(TRACKERS_URL);
    expect(calls[0]?.[1]?.method).toBe('POST');
    const body = calls[0]?.[1]?.body;
    expect(JSON.parse(typeof body === 'string' ? body : '')).toEqual({
      kind: 'linear',
      name: 'Mobile',
      team: 'ENG',
      token: 'lin_api_example',
    });
  });

  it('posts no site or email for Linear, even when typed', async () => {
    const { calls, fetchImpl } = posting(addedConnection);
    await trackerAdder(fetchImpl)({
      ...input,
      site: 'acme.atlassian.net',
      email: 'ada@example.com',
    });
    expect(sentBody(calls)).toEqual({
      kind: 'linear',
      name: 'Mobile',
      team: 'ENG',
      token: 'lin_api_example',
    });
  });

  it('posts a Jira connection as typed, the project key as team', async () => {
    const { calls, fetchImpl } = posting(addedJiraConnection);
    await expect(trackerAdder(fetchImpl)(JIRA_INPUT)).resolves.toEqual({
      status: 'added',
      connection: addedJiraConnection,
    });
    expect(calls).toHaveLength(1);
    expect(calls[0]?.[1]?.method).toBe('POST');
    expect(sentBody(calls)).toEqual({
      kind: 'jira',
      name: 'Helpdesk',
      site: 'acme.atlassian.net',
      email: 'ada@example.com',
      team: 'ABC',
      token: 'jira_api_example',
    });
  });

  it.each([
    [409, 'NAME_TAKEN', undefined, 'name'],
    [400, 'INVALID_FIELD', 'name', 'name'],
    [422, 'NO_TEAM', undefined, 'team'],
    [400, 'INVALID_FIELD', 'team', 'team'],
    [422, 'BAD_TOKEN', undefined, 'token'],
    [400, 'INVALID_FIELD', 'token', 'token'],
    [400, 'INVALID_FIELD', 'site', 'site'],
    [400, 'INVALID_FIELD', 'email', 'email'],
    [422, 'NO_TEAM', 'team', 'team'],
    [422, 'BAD_TOKEN', 'token', 'token'],
  ])(
    'puts a %s %s (field %s) under %s',
    async (status, error, field, expected) => {
      const body = { error, message: 'Refused.', field };
      await expect(
        trackerAdder(answering(status, body))(input),
      ).resolves.toEqual({
        status: 'invalid',
        field: expected,
        message: 'Refused.',
      });
    },
  );

  it.each([
    [422, 'RATE_LIMITED', undefined],
    [503, 'TRACKER_UNREACHABLE', undefined],
    [503, 'NO_SECRET_KEY', undefined],
    [400, 'INVALID_FIELD', 'kind'],
    [400, 'INVALID_FIELD', 'other'],
    [422, 'RATE_LIMITED', 'site'],
    [422, 'OTHER_WORKSPACE', 'name'],
  ])('puts a %s %s above the buttons', async (status, error, field) => {
    const body = { error, message: 'Refused.', field };
    await expect(trackerAdder(answering(status, body))(input)).resolves.toEqual(
      { status: 'failed', message: 'Refused.' },
    );
  });

  it('reads an unreachable database', async () => {
    await expect(
      trackerAdder(
        answering(503, { status: 'unreachable', refreshSeconds: 10 }),
      )(input),
    ).resolves.toEqual({ status: 'failed', message: DATABASE_UNREACHABLE });
  });

  it.each([
    ['a network error', failing],
    ['a 401', answering(401, { error: 'Unauthorized', message: 'Signed out' })],
    ['a body without a message', answering(413, { error: 'Too large' })],
    ['a body that is not JSON', () => Promise.resolve(new Response('oops'))],
    ['a 201 without a connection', answering(201, { id: 3 })],
  ])('cannot reach the server on %s', async (_, fetchImpl) => {
    await expect(trackerAdder(fetchImpl)(input)).resolves.toEqual({
      status: 'failed',
      message: SERVER_UNREACHABLE,
    });
  });
});
