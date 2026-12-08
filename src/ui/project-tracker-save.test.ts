import { describe, expect, it } from 'vitest';
import { DATABASE_UNREACHABLE, SERVER_UNREACHABLE } from './auth-api.ts';
import { linearTracker } from './project-tracker-fixtures.ts';
import { projectTrackerSaver } from './project-tracker-save.ts';

function answering(
  status: number,
  body: unknown,
  calls: RequestInit[] = [],
): typeof fetch {
  return (_input, init) => {
    if (init !== undefined) calls.push(init);
    return Promise.resolve(
      new Response(JSON.stringify(body), {
        status,
        headers: { 'content-type': 'application/json' },
      }),
    );
  };
}

const body = {
  connection: 2,
  team: null,
  project: 'project-web',
  label: null,
  token: 'lin_api_key',
};

describe('projectTrackerSaver', () => {
  it('sends the choice and reads the saved tracker', async () => {
    const calls: RequestInit[] = [];
    const tracker = linearTracker();
    await expect(
      projectTrackerSaver(answering(200, tracker, calls))(7, body),
    ).resolves.toEqual({ status: 'saved', tracker });
    expect(calls[0]?.method).toBe('PUT');
    const sent = calls[0]?.body;
    expect(typeof sent === 'string' ? JSON.parse(sent) : sent).toEqual(body);
  });

  it('reads a field refusal', async () => {
    await expect(
      projectTrackerSaver(
        answering(400, {
          error: 'INVALID_FIELD',
          message: 'Token is too long',
          field: 'token',
        }),
      )(7, body),
    ).resolves.toEqual({
      status: 'invalid',
      field: 'token',
      message: 'Token is too long',
    });
  });

  it('reads the missing statuses of a refused check', async () => {
    await expect(
      projectTrackerSaver(
        answering(422, {
          error: 'MISSING_STATES',
          message: 'Linear team ENG has no status for: Blocked.',
          missing: [
            { key: 'blocked', name: 'Blocked' },
            { key: 'other', name: 'Other' },
          ],
        }),
      )(7, body),
    ).resolves.toEqual({
      status: 'failed',
      message: 'Linear team ENG has no status for: Blocked.',
      missing: ['blocked'],
    });
  });

  it('tells a missing project from a missing connection', async () => {
    await expect(
      projectTrackerSaver(answering(404, { error: 'Not found' }))(7, body),
    ).resolves.toEqual({ status: 'missing' });
    await expect(
      projectTrackerSaver(
        answering(404, {
          error: 'CONNECTION_NOT_FOUND',
          message: 'No connection has this id.',
          field: 'connection',
        }),
      )(7, body),
    ).resolves.toEqual({
      status: 'failed',
      message: 'No connection has this id.',
      missing: [],
    });
  });

  it('reads the database down, other answers and the network', async () => {
    const save = (fetchImpl: typeof fetch) =>
      projectTrackerSaver(fetchImpl)(7, body);
    await expect(
      save(answering(503, { status: 'unreachable', refreshSeconds: 60 })),
    ).resolves.toMatchObject({ message: DATABASE_UNREACHABLE });
    await expect(
      save(
        answering(409, {
          error: 'JOBS_RUNNING',
          message: "Wait for the project's queued and running jobs to end.",
        }),
      ),
    ).resolves.toMatchObject({
      message: "Wait for the project's queued and running jobs to end.",
    });
    await expect(save(answering(500, 'oops'))).resolves.toMatchObject({
      message: SERVER_UNREACHABLE,
    });
    await expect(
      save(() => Promise.reject(new Error('offline'))),
    ).resolves.toEqual({
      status: 'failed',
      message: SERVER_UNREACHABLE,
      missing: [],
    });
  });
});
