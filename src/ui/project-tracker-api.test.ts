import { describe, expect, it } from 'vitest';
import { DATABASE_UNREACHABLE, SERVER_UNREACHABLE } from './auth-api.ts';
import {
  JOBS_RUNNING_MESSAGE,
  gitHostTrackerSetter,
  projectTrackerLoader,
  trackerOptionsLoader,
} from './project-tracker-api.ts';
import {
  gitHostTracker,
  jiraTracker,
  linearTracker,
  teamStates,
} from './project-tracker-fixtures.ts';

interface Call {
  url: string;
  init: RequestInit | undefined;
}

function answering(
  status: number,
  body: unknown,
  calls: Call[] = [],
): typeof fetch {
  return (input, init) => {
    calls.push({
      url: input instanceof Request ? input.url : input.toString(),
      init,
    });
    return Promise.resolve(
      new Response(JSON.stringify(body), {
        status,
        headers: { 'content-type': 'application/json' },
      }),
    );
  };
}

const failing: typeof fetch = () => Promise.reject(new Error('offline'));

describe('projectTrackerLoader', () => {
  it("reads the project's tracker", async () => {
    const calls: Call[] = [];
    const tracker = linearTracker({
      ownToken: {
        setAt: '2026-03-12T10:00:00Z',
        setBy: { id: 1, name: 'Ada' },
      },
    });
    await expect(
      projectTrackerLoader(answering(200, tracker, calls))(7),
    ).resolves.toEqual({ status: 'ok', tracker });
    expect(calls.map(({ url }) => url)).toEqual([
      '/api/admin/projects/7/tracker',
    ]);
    await expect(
      projectTrackerLoader(answering(200, gitHostTracker(null)))(7),
    ).resolves.toEqual({ status: 'ok', tracker: gitHostTracker(null) });
  });

  it('reads a missing project, the database down, and any other failure', async () => {
    await expect(
      projectTrackerLoader(answering(404, { error: 'Not found' }))(7),
    ).resolves.toEqual({ status: 'missing' });
    await expect(
      projectTrackerLoader(
        answering(503, { status: 'unreachable', refreshSeconds: 5 }),
      )(7),
    ).resolves.toEqual({ status: 'failed', message: DATABASE_UNREACHABLE });
    await expect(projectTrackerLoader(failing)(7)).resolves.toEqual({
      status: 'failed',
      message: SERVER_UNREACHABLE,
    });
    await expect(
      projectTrackerLoader(answering(403, { error: 'Forbidden' }))(7),
    ).resolves.toEqual({ status: 'failed', message: SERVER_UNREACHABLE });
    await expect(
      projectTrackerLoader(answering(200, { status: 'ok' }))(7),
    ).resolves.toEqual({ status: 'failed', message: SERVER_UNREACHABLE });
  });

  it('reads the unclosed keys, and refuses an answer whose list is not one of keys', async () => {
    const tracker = jiraTracker({ unclosed: ['ABC-12', 'ABC-15'] });
    await expect(
      projectTrackerLoader(answering(200, tracker))(7),
    ).resolves.toEqual({ status: 'ok', tracker });
    for (const unclosed of [undefined, null, 'ABC-12', [12]]) {
      await expect(
        projectTrackerLoader(answering(200, { ...tracker, unclosed }))(7),
      ).resolves.toEqual({ status: 'failed', message: SERVER_UNREACHABLE });
    }
  });
});

describe('trackerOptionsLoader', () => {
  it("reads the team's statuses for a connection and a team", async () => {
    const calls: Call[] = [];
    const body = { teams: [], projects: [], labels: [], states: teamStates };
    await expect(
      trackerOptionsLoader(answering(200, body, calls))(7, 2, 'ENG'),
    ).resolves.toEqual({ status: 'ok', ...body });
    expect(calls.map(({ url }) => url)).toEqual([
      '/api/admin/projects/7/tracker/options?connection=2&team=ENG',
    ]);
  });

  it('gives the message of a refusal', async () => {
    const answers: [number, string, string][] = [
      [422, 'BAD_TOKEN', 'Linear refused this API key.'],
      [429, 'RATE_LIMITED', 'Linear rate limit reached. Try again later.'],
      [503, 'TRACKER_UNREACHABLE', 'Could not reach Linear.'],
      [422, 'NO_TEAM', 'Linear has no team ENG that this key can read.'],
      [422, 'KEY_UNREADABLE', 'The API key cannot be decrypted: set it again.'],
      [503, 'NO_SECRET_KEY', 'No secret key: set FACTORYDECK_SECRET_KEY'],
    ];
    for (const [status, error, message] of answers) {
      await expect(
        trackerOptionsLoader(answering(status, { error, message }))(
          7,
          2,
          'ENG',
        ),
      ).resolves.toEqual({ status: 'failed', message });
    }
  });

  it('says the server could not be reached on a network error', async () => {
    await expect(trackerOptionsLoader(failing)(7, 2, 'ENG')).resolves.toEqual({
      status: 'failed',
      message: SERVER_UNREACHABLE,
    });
    await expect(
      trackerOptionsLoader(answering(200, { states: 'none' }))(7, 2, 'ENG'),
    ).resolves.toEqual({ status: 'failed', message: SERVER_UNREACHABLE });
    await expect(
      trackerOptionsLoader(
        answering(503, { status: 'unreachable', refreshSeconds: 5 }),
      )(7, 2, 'ENG'),
    ).resolves.toEqual({ status: 'failed', message: DATABASE_UNREACHABLE });
  });
});

describe('gitHostTrackerSetter', () => {
  it('sends the git host as tracker and reads the answer', async () => {
    const calls: Call[] = [];
    await expect(
      gitHostTrackerSetter(answering(200, gitHostTracker(), calls))(7),
    ).resolves.toEqual({ status: 'saved', tracker: gitHostTracker() });
    expect(calls).toEqual([
      {
        url: '/api/admin/projects/7/tracker',
        init: {
          method: 'PUT',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ connection: null }),
        },
      },
    ]);
  });

  it('reads each failure', async () => {
    await expect(
      gitHostTrackerSetter(
        answering(409, { error: 'JOBS_RUNNING', message: 'Wait.' }),
      )(7),
    ).resolves.toEqual({ status: 'failed', message: JOBS_RUNNING_MESSAGE });
    await expect(
      gitHostTrackerSetter(answering(404, { error: 'Not found' }))(7),
    ).resolves.toEqual({ status: 'missing' });
    await expect(
      gitHostTrackerSetter(
        answering(503, { status: 'unreachable', refreshSeconds: 5 }),
      )(7),
    ).resolves.toEqual({ status: 'failed', message: DATABASE_UNREACHABLE });
    await expect(gitHostTrackerSetter(failing)(7)).resolves.toEqual({
      status: 'failed',
      message: SERVER_UNREACHABLE,
    });
    await expect(
      gitHostTrackerSetter(answering(403, { error: 'Forbidden' }))(7),
    ).resolves.toEqual({ status: 'failed', message: SERVER_UNREACHABLE });
  });
});
