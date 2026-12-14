import { describe, expect, it, vi } from 'vitest';
import {
  DEMO_JIRA,
  DEMO_JIRA_EMAIL,
  DEMO_JIRA_SITE,
  DEMO_JIRA_TOKEN,
  fakeJira,
} from '../demo/fake-jira.ts';
import type { Clock } from './deadline.ts';
import {
  JIRA_TIMEOUT_MS,
  type JiraAnswer,
  type JiraRequest,
  type JiraTransport,
  checkJiraCredentials,
} from './jira.ts';

const CREDENTIALS = {
  site: DEMO_JIRA_SITE,
  email: DEMO_JIRA_EMAIL,
  token: DEMO_JIRA_TOKEN,
};

const MYSELF = '/rest/api/3/myself';
const PROJECT = '/rest/api/3/project/ABC';

const BAD_TOKEN = {
  status: 'refused',
  error: 'BAD_TOKEN',
  message: 'Jira refused this email and API token.',
  field: 'token',
};
const NO_PROJECT = {
  status: 'refused',
  error: 'NO_TEAM',
  message: 'Jira has no project ABC that this account can read.',
  field: 'team',
};
const RATE_LIMITED = {
  status: 'refused',
  error: 'RATE_LIMITED',
  message: "Jira's rate limit is reached; try again in a few minutes.",
};
const UNREACHABLE = {
  status: 'unreachable',
  error: 'TRACKER_UNREACHABLE',
  message: 'Jira did not answer.',
};

function answer(status: number, body: unknown = ''): JiraAnswer {
  return {
    status,
    headers: {},
    body: typeof body === 'string' ? body : JSON.stringify(body),
  };
}

const GOOD: Record<string, JiraAnswer> = {
  [MYSELF]: answer(200, { accountId: 'account-1' }),
  [PROJECT]: answer(200, { id: '1', key: 'ABC', name: 'Alpha' }),
};

function answering(answers: Record<string, JiraAnswer | Error>): {
  transport: JiraTransport;
  paths: string[];
} {
  const paths: string[] = [];
  const transport: JiraTransport = (request) => {
    paths.push(request.path);
    const found = answers[request.path] ?? GOOD[request.path];
    if (found === undefined) return Promise.reject(new Error('no answer'));
    return found instanceof Error
      ? Promise.reject(found)
      : Promise.resolve(found);
  };
  return { transport, paths };
}

interface Timer {
  ms: number;
  fire: () => void;
  cleared: boolean;
}

function controlledClock(): { clock: Clock; timers: Timer[] } {
  const timers: Timer[] = [];
  const clock: Clock = (ms) => {
    const timer: Timer = { ms, fire: () => undefined, cleared: false };
    const elapsed = new Promise<void>((resolve) => {
      timer.fire = resolve;
    });
    timers.push(timer);
    return {
      elapsed,
      clear: () => {
        timer.cleared = true;
      },
    };
  };
  return { clock, timers };
}

describe('checkJiraCredentials', () => {
  it('passes after /myself, then the project, each once with the credentials', async () => {
    const calls: JiraRequest[] = [];
    const fake = fakeJira(DEMO_JIRA);
    const transport: JiraTransport = (request) => {
      calls.push(request);
      return fake(request);
    };
    expect(await checkJiraCredentials(transport, CREDENTIALS, 'abc')).toEqual({
      status: 'ok',
    });
    expect(calls.map(({ method, path }) => [method, path])).toEqual([
      ['GET', MYSELF],
      ['GET', PROJECT],
    ]);
    expect(calls[0]).toMatchObject(CREDENTIALS);
    expect(calls[1]).toMatchObject(CREDENTIALS);
  });

  it('URL-encodes the project key', async () => {
    const { transport, paths } = answering({
      '/rest/api/3/project/A%2FB': answer(200, { key: 'A/B' }),
    });
    expect(await checkJiraCredentials(transport, CREDENTIALS, 'a/b')).toEqual({
      status: 'ok',
    });
    expect(paths).toEqual([MYSELF, '/rest/api/3/project/A%2FB']);
  });

  it.each([
    ['401 on /myself', { [MYSELF]: answer(401) }, BAD_TOKEN, 1],
    ['403 on /myself', { [MYSELF]: answer(403) }, BAD_TOKEN, 1],
    ['429 on /myself', { [MYSELF]: answer(429) }, RATE_LIMITED, 1],
    ['404 on /myself', { [MYSELF]: answer(404) }, UNREACHABLE, 1],
    ['500 on /myself', { [MYSELF]: answer(500) }, UNREACHABLE, 1],
    ['a redirect on /myself', { [MYSELF]: answer(302) }, UNREACHABLE, 1],
    [
      'a 200 /myself that is not JSON',
      { [MYSELF]: answer(200, '<html>Log in</html>') },
      UNREACHABLE,
      1,
    ],
    [
      'a 200 /myself without accountId',
      { [MYSELF]: answer(200, { accountId: 7 }) },
      UNREACHABLE,
      1,
    ],
    [
      'a 200 /myself that is a JSON array',
      { [MYSELF]: answer(200, [{ accountId: 'a' }]) },
      UNREACHABLE,
      1,
    ],
    [
      'a network error on /myself',
      { [MYSELF]: new Error('x') },
      UNREACHABLE,
      1,
    ],
    ['401 on the project', { [PROJECT]: answer(401) }, BAD_TOKEN, 2],
    ['403 on the project', { [PROJECT]: answer(403) }, NO_PROJECT, 2],
    ['404 on the project', { [PROJECT]: answer(404) }, NO_PROJECT, 2],
    ['429 on the project', { [PROJECT]: answer(429) }, RATE_LIMITED, 2],
    ['503 on the project', { [PROJECT]: answer(503) }, UNREACHABLE, 2],
    ['a redirect on the project', { [PROJECT]: answer(301) }, UNREACHABLE, 2],
    [
      'a 200 project under another key',
      { [PROJECT]: answer(200, { key: 'NEW' }) },
      NO_PROJECT,
      2,
    ],
    [
      'a 200 project that is not JSON',
      { [PROJECT]: answer(200, 'ABC') },
      UNREACHABLE,
      2,
    ],
    [
      'a 200 project without a key',
      { [PROJECT]: answer(200, { id: '1' }) },
      UNREACHABLE,
      2,
    ],
    [
      'a network error on the project',
      { [PROJECT]: new TypeError('fetch failed') },
      UNREACHABLE,
      2,
    ],
  ])('answers %s', async (_case, answers, expected, requests) => {
    const { transport, paths } = answering(answers);
    expect(await checkJiraCredentials(transport, CREDENTIALS, 'ABC')).toEqual(
      expected,
    );
    expect(paths).toHaveLength(requests);
  });

  it('gives up on /myself after 10 seconds of its clock, and aborts the request', async () => {
    const { clock, timers } = controlledClock();
    let signal: AbortSignal | undefined;
    const transport: JiraTransport = (request) => {
      signal = request.signal;
      return fakeJira({ ...DEMO_JIRA, answers: { [MYSELF]: 'hang' } })(request);
    };
    const check = checkJiraCredentials(transport, CREDENTIALS, 'ABC', clock);
    await vi.waitFor(() => {
      expect(timers).toHaveLength(1);
    });
    expect(timers[0]?.ms).toBe(JIRA_TIMEOUT_MS);
    expect(JIRA_TIMEOUT_MS).toBe(10_000);
    expect(signal?.aborted).toBe(false);
    timers[0]?.fire();
    expect(await check).toEqual(UNREACHABLE);
    expect(signal?.aborted).toBe(true);
    expect(timers).toHaveLength(1);
  });

  it('gives each request its own 10 seconds, the project included', async () => {
    const { clock, timers } = controlledClock();
    const check = checkJiraCredentials(
      fakeJira({ ...DEMO_JIRA, answers: { [PROJECT]: 'hang' } }),
      CREDENTIALS,
      'ABC',
      clock,
    );
    await vi.waitFor(() => {
      expect(timers).toHaveLength(2);
    });
    expect(timers.map(({ ms, cleared }) => [ms, cleared])).toEqual([
      [JIRA_TIMEOUT_MS, true],
      [JIRA_TIMEOUT_MS, false],
    ]);
    timers[1]?.fire();
    expect(await check).toEqual(UNREACHABLE);
  });

  it('keeps answers that come before the limit, clearing each timer', async () => {
    const { clock, timers } = controlledClock();
    expect(
      await checkJiraCredentials(
        fakeJira(DEMO_JIRA),
        CREDENTIALS,
        'OPS',
        clock,
      ),
    ).toEqual({ status: 'ok' });
    expect(timers.map(({ cleared }) => cleared)).toEqual([true, true]);
  });

  it('runs on a real 10-second timer by default', async () => {
    vi.useFakeTimers();
    try {
      const check = checkJiraCredentials(
        fakeJira({ ...DEMO_JIRA, answers: { [MYSELF]: 'hang' } }),
        CREDENTIALS,
        'ABC',
      );
      await vi.advanceTimersByTimeAsync(JIRA_TIMEOUT_MS);
      expect(await check).toEqual(UNREACHABLE);
    } finally {
      vi.useRealTimers();
    }
  });
});
