import { describe, expect, it } from 'vitest';
import { DATABASE_UNREACHABLE, SERVER_UNREACHABLE } from './auth-api.ts';
import { TRACKERS_URL, trackerRemover, trackerSaver } from './trackers-api.ts';
import { jiraConnection, renamedConnection } from './trackers-fixtures.ts';
import { connectionValues, trackerChanges } from './trackers-view.ts';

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

type Call = [string, RequestInit | undefined];

function recording(calls: Call[], answer: typeof fetch): typeof fetch {
  return (url, init) => {
    calls.push([url instanceof Request ? url.url : url.toString(), init]);
    return answer(url, init);
  };
}

describe('trackerSaver', () => {
  it('patches only the fields given and reads the connection saved', async () => {
    const calls: Call[] = [];
    const save = trackerSaver(
      recording(calls, answering(200, renamedConnection)),
    );
    await expect(save(2, { name: 'Zeta' })).resolves.toEqual({
      status: 'saved',
      connection: renamedConnection,
    });
    expect(calls).toHaveLength(1);
    expect(calls[0]?.[0]).toBe(`${TRACKERS_URL}/2`);
    expect(calls[0]?.[1]?.method).toBe('PATCH');
    const body = calls[0]?.[1]?.body;
    expect(JSON.parse(typeof body === 'string' ? body : '')).toEqual({
      name: 'Zeta',
    });
  });

  it('patches the changed Jira fields, never the site', async () => {
    const calls: Call[] = [];
    const save = trackerSaver(recording(calls, answering(200, jiraConnection)));
    const changes = trackerChanges(jiraConnection, {
      ...connectionValues(jiraConnection),
      site: 'other.atlassian.net',
      email: 'Bob@Example.com',
      team: 'ops',
      token: 'jira_new',
    });
    await save(jiraConnection.id, changes);
    const body = calls[0]?.[1]?.body;
    expect(JSON.parse(typeof body === 'string' ? body : '')).toEqual({
      email: 'Bob@Example.com',
      team: 'ops',
      token: 'jira_new',
    });
  });

  it('reads a 404 as a connection removed meanwhile', async () => {
    await expect(
      trackerSaver(
        answering(404, { error: 'NOT_FOUND', message: 'Not found' }),
      )(2, { name: 'Zeta' }),
    ).resolves.toEqual({ status: 'missing' });
  });

  it.each([
    [409, 'NAME_TAKEN', undefined, 'name'],
    [400, 'INVALID_FIELD', 'name', 'name'],
    [422, 'NO_TEAM', undefined, 'team'],
    [400, 'INVALID_FIELD', 'team', 'team'],
    [422, 'BAD_TOKEN', undefined, 'token'],
    [422, 'KEY_UNREADABLE', 'token', 'token'],
    [400, 'INVALID_FIELD', 'token', 'token'],
    [400, 'INVALID_FIELD', 'email', 'email'],
    [422, 'NO_TEAM', 'team', 'team'],
  ])(
    'puts a %s %s (field %s) under %s',
    async (status, error, field, expected) => {
      const body = { error, message: 'Refused.', field };
      await expect(
        trackerSaver(answering(status, body))(2, { team: 'ops' }),
      ).resolves.toEqual({
        status: 'invalid',
        field: expected,
        message: 'Refused.',
      });
    },
  );

  it.each([
    [409, 'DEFAULT_TEAM_IN_USE'],
    [422, 'OTHER_WORKSPACE'],
    [422, 'RATE_LIMITED'],
    [503, 'TRACKER_UNREACHABLE'],
    [503, 'NO_SECRET_KEY'],
    [400, 'INVALID_FIELD'],
  ])('puts a %s %s above the buttons', async (status, error) => {
    const body = { error, message: 'Refused.' };
    await expect(
      trackerSaver(answering(status, body))(2, { team: 'OPS' }),
    ).resolves.toEqual({ status: 'failed', message: 'Refused.' });
  });

  it('reads an unreachable database', async () => {
    await expect(
      trackerSaver(
        answering(503, { status: 'unreachable', refreshSeconds: 9 }),
      )(2, { name: 'Zeta' }),
    ).resolves.toEqual({ status: 'failed', message: DATABASE_UNREACHABLE });
  });

  it.each([
    ['a network error', failing],
    ['a 401', answering(401, { error: 'Unauthorized', message: 'Signed out' })],
    ['a 200 without a connection', answering(200, { id: 2 })],
    ['a body that is not JSON', () => Promise.resolve(new Response('oops'))],
  ])('cannot reach the server on %s', async (_, fetchImpl) => {
    await expect(trackerSaver(fetchImpl)(2, { name: 'Zeta' })).resolves.toEqual(
      { status: 'failed', message: SERVER_UNREACHABLE },
    );
  });
});

describe('trackerRemover', () => {
  it('deletes the connection', async () => {
    const calls: Call[] = [];
    const remove = trackerRemover(recording(calls, answering(204)));
    await expect(remove(2)).resolves.toEqual({ status: 'removed' });
    expect(calls).toEqual([[`${TRACKERS_URL}/2`, { method: 'DELETE' }]]);
  });

  it('reads a 404 as a connection removed meanwhile', async () => {
    await expect(
      trackerRemover(answering(404, { error: 'NOT_FOUND' }))(2),
    ).resolves.toEqual({ status: 'missing' });
  });

  it('shows the projects that use the connection', async () => {
    const body = {
      error: 'CONNECTION_IN_USE',
      message: 'Projects use this connection: Web app.',
      projects: [{ slug: 'web', name: 'Web app' }],
    };
    await expect(trackerRemover(answering(409, body))(2)).resolves.toEqual({
      status: 'failed',
      message: 'Projects use this connection: Web app.',
    });
  });

  it('reads an unreachable database', async () => {
    await expect(
      trackerRemover(answering(503, { status: 'unreachable' }))(2),
    ).resolves.toEqual({ status: 'failed', message: DATABASE_UNREACHABLE });
  });

  it.each([
    ['a network error', failing],
    ['a 401', answering(401, { error: 'Unauthorized' })],
    ['a 409 without a message', answering(409, { error: 'CONNECTION_IN_USE' })],
    ['a 500', answering(500, { message: 'Boom' })],
  ])('cannot reach the server on %s', async (_, fetchImpl) => {
    await expect(trackerRemover(fetchImpl)(2)).resolves.toEqual({
      status: 'failed',
      message: SERVER_UNREACHABLE,
    });
  });
});
