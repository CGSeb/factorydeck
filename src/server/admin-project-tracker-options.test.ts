import { eq } from 'drizzle-orm';
import { describe, expect, it } from 'vitest';
import { project, trackerConnection } from '../db/schema.ts';
import {
  DEMO_LINEAR,
  DEMO_LINEAR_KEY,
  fakeLinear,
} from '../demo/fake-linear.ts';
import type { LinearRequest } from '../trackers/linear.ts';
import {
  addProject,
  invalid,
  putTracker,
  refused,
  setUp,
  storedProject,
  trackerPath,
} from '../test/project-tracker.ts';
import { h, useHarness } from '../test/team-status.ts';
import { type Answer, asDev, asManager, call } from '../test/trackers.ts';

useHarness();

function options(
  cookie: string,
  id: number | string,
  query: string,
): Promise<Answer> {
  return call('GET', `${trackerPath(id)}/options${query}`, cookie);
}

const ENG_OPTIONS = {
  teams: [
    { key: 'ENG', name: 'Engineering' },
    { key: 'OPS', name: 'Operations' },
  ],
  projects: [{ id: 'project-web', name: 'Web app' }],
  labels: [{ name: 'factory' }, { name: 'web' }],
  states: [
    { name: 'Backlog', type: 'backlog' },
    { name: 'Canceled', type: 'canceled' },
    { name: 'Done', type: 'completed' },
    { name: 'In Progress', type: 'started' },
    { name: 'In Review', type: 'started' },
    { name: 'Todo', type: 'unstarted' },
  ],
};

function teamsOf(calls: LinearRequest[]): unknown[] {
  return calls.slice(1).map(({ variables }) => variables['team']);
}

describe('GET tracker options', () => {
  it("answers the lists of the connection's default team, and stores nothing", async () => {
    const { cookie, id, connection, calls } = await setUp();
    const before = await storedProject(id);
    expect(
      await options(cookie, id, `?connection=${String(connection)}`),
    ).toEqual({ status: 200, body: ENG_OPTIONS });
    expect(teamsOf(calls).filter((team) => team !== undefined)).toEqual([
      'ENG',
      'ENG',
      'ENG',
    ]);
    expect(await storedProject(id)).toEqual(before);
  });

  it('answers the lists of the given team, trimmed and upper-cased', async () => {
    const { cookie, id, connection } = await setUp();
    expect(
      await options(
        cookie,
        id,
        `?connection=${String(connection)}&team=%20ops%20`,
      ),
    ).toEqual({
      status: 200,
      body: {
        ...ENG_OPTIONS,
        projects: [],
        labels: [{ name: 'factory' }],
      },
    });
  });

  it('works for a project not collected yet', async () => {
    const { cookie, connection } = await setUp();
    const id = await addProject('Fresh', 'github.com/example-org/fresh');
    expect(
      await options(cookie, id, `?connection=${String(connection)}`),
    ).toMatchObject({ status: 200 });
  });

  it("uses the project's own key over the connection's", async () => {
    const { cookie, id, connection } = await setUp();
    const ownKey = 'lin_api_own_key';
    h.linear = fakeLinear({ ...DEMO_LINEAR, key: ownKey });
    expect(
      await putTracker(cookie, id, { connection, token: ownKey }),
    ).toMatchObject({ status: 200 });
    const keys: string[] = [];
    const fake = fakeLinear({ ...DEMO_LINEAR, key: ownKey });
    h.linear = (request) => {
      keys.push(request.key);
      return fake(request);
    };
    expect(
      await options(cookie, id, `?connection=${String(connection)}`),
    ).toMatchObject({ status: 200 });
    expect(new Set(keys)).toEqual(new Set([ownKey]));
    const other = await addProject('Other', 'github.com/example-org/other');
    h.linear = fakeLinear(DEMO_LINEAR);
    expect(
      await options(cookie, other, `?connection=${String(connection)}`),
    ).toMatchObject({ status: 200 });
  });
});

describe('the refusals of GET tracker options, the first that applies winning', () => {
  it('is for managers only', async () => {
    const { connection } = await setUp();
    const cookie = await asDev();
    expect(await options(cookie, 999, `?team=e-ng`)).toEqual({
      status: 403,
      body: { error: 'Managers only' },
    });
    const response = await h
      .app()
      .request(
        `/api/admin/projects/1/tracker/options?connection=${String(connection)}`,
      );
    expect(response.status).toBe(401);
  });

  it('answers 404 for a project that does not exist, before the query', async () => {
    const cookie = await asManager();
    for (const id of [999, 0, 'x']) {
      expect(await options(cookie, id, '?team=e-ng')).toEqual({
        status: 404,
        body: { error: 'Not found' },
      });
    }
  });

  it('refuses a missing connection, then a team that is not a team key', async () => {
    const { cookie, id, calls } = await setUp();
    const required = invalid('connection', 'Connection is required');
    for (const query of ['', '?team=e-ng', '?connection=', '?connection=%20']) {
      expect(await options(cookie, id, query)).toEqual(required);
    }
    expect(await options(cookie, id, '?connection=abc&team=e-ng')).toEqual(
      invalid(
        'team',
        'Team must be a team key: a capital letter, then up to 9 capital letters or digits',
      ),
    );
    expect(await options(cookie, id, '?connection=1&team=%20')).toEqual(
      invalid('team', 'Team is required'),
    );
    expect(
      await options(cookie, id, '?connection=1&team=ABCDEFGHIJK'),
    ).toMatchObject({ status: 400, body: { field: 'team' } });
    expect(calls).toHaveLength(1);
  });

  it('answers CONNECTION_NOT_FOUND for an id that is not a positive integer or no connection', async () => {
    const { cookie, id, calls } = await setUp();
    h.secretKey = undefined;
    for (const connection of ['abc', '0', '-1', '1.5', '999']) {
      expect(await options(cookie, id, `?connection=${connection}`)).toEqual({
        status: 404,
        body: {
          error: 'CONNECTION_NOT_FOUND',
          message: 'No connection has this id.',
          field: 'connection',
        },
      });
    }
    expect(calls).toHaveLength(1);
  });

  it('answers NO_SECRET_KEY, then KEY_UNREADABLE', async () => {
    const { cookie, id, connection, calls } = await setUp();
    const secret = h.secretKey;
    h.secretKey = undefined;
    const query = `?connection=${String(connection)}`;
    expect(await options(cookie, id, query)).toEqual(
      refused(
        'NO_SECRET_KEY',
        'No secret key: set FACTORYDECK_SECRET_KEY',
        503,
      ),
    );
    h.secretKey = secret;
    await h.db
      .update(trackerConnection)
      .set({ tokenCiphertext: 'v1:broken' })
      .where(eq(trackerConnection.id, connection));
    expect(await options(cookie, id, `${query}&team=QA`)).toEqual({
      status: 422,
      body: {
        error: 'KEY_UNREADABLE',
        message: 'The API key cannot be decrypted: set it again.',
        field: 'token',
      },
    });
    expect(calls).toHaveLength(1);
  });

  it("answers KEY_UNREADABLE for the project's own key", async () => {
    const { cookie, id, connection } = await setUp();
    await putTracker(cookie, id, { connection, token: DEMO_LINEAR_KEY });
    await h.db
      .update(project)
      .set({ trackerTokenCiphertext: 'v1:broken' })
      .where(eq(project.id, id));
    expect(
      await options(cookie, id, `?connection=${String(connection)}`),
    ).toMatchObject({ status: 422, body: { error: 'KEY_UNREADABLE' } });
  });

  it("answers Linear's refusals, then NO_TEAM", async () => {
    const { cookie, id, connection } = await setUp();
    const query = `?connection=${String(connection)}&team=QA`;
    expect(await options(cookie, id, query)).toEqual(
      refused('NO_TEAM', 'Linear has no team QA that this key can read.'),
    );
    const cases: [number, Answer][] = [
      [401, refused('BAD_TOKEN', 'Linear refused this API key.')],
      [
        429,
        refused(
          'RATE_LIMITED',
          "Linear's rate limit is reached; try again in a few minutes.",
        ),
      ],
      [500, refused('TRACKER_UNREACHABLE', 'Linear did not answer.', 503)],
    ];
    for (const [status, expected] of cases) {
      h.linear = () => Promise.resolve({ status, headers: {}, body: {} });
      expect(await options(cookie, id, query)).toEqual(expected);
    }
    h.linear = () => Promise.reject(new Error('offline'));
    expect(await options(cookie, id, query)).toEqual(
      refused('TRACKER_UNREACHABLE', 'Linear did not answer.', 503),
    );
  });

  it('answers unreachable when the database does not answer', async () => {
    const { cookie, id, connection } = await setUp();
    h.databaseUp = () => false;
    expect(
      await options(cookie, id, `?connection=${String(connection)}`),
    ).toEqual({
      status: 503,
      body: { status: 'unreachable', refreshSeconds: 10 },
    });
  });
});
