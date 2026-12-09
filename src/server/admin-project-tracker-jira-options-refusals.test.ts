import { eq } from 'drizzle-orm';
import { describe, expect, it } from 'vitest';
import { trackerConnection } from '../db/schema.ts';
import { fakeJira } from '../demo/fake-jira.ts';
import {
  JIRA_DATA,
  LABELS,
  SEARCH,
  STATUSES,
  options,
  setUpJira,
} from '../test/project-tracker-jira.ts';
import { invalid, refused } from '../test/project-tracker.ts';
import { h, useHarness } from '../test/team-status.ts';
import {
  SECRET,
  created,
  useFakeJira,
  useFakeLinear,
} from '../test/trackers.ts';

useHarness();

describe('GET tracker options refusals with a Jira connection', () => {
  it("checks the team at the 400 step with the connection's wording, before CONNECTION_NOT_FOUND", async () => {
    const { cookie, id, connection, calls } = await setUpJira();
    useFakeLinear();
    const linear = await created(cookie);
    expect(await options(cookie, id, '?team=ABC')).toEqual(
      invalid('connection', 'Connection is required'),
    );
    expect(
      await options(cookie, id, `?connection=${String(connection)}&team=ABC_D`),
    ).toEqual(
      invalid('team', 'Jira project keys with an underscore are not supported'),
    );
    expect(
      await options(cookie, id, `?connection=${String(connection)}&team=%20`),
    ).toEqual(invalid('team', 'Project key is required'));
    const linearWording = invalid(
      'team',
      'Team must be a team key: a capital letter, then up to 9 capital letters or digits',
    );
    for (const other of [linear, linear + 100, 'x']) {
      expect(
        await options(cookie, id, `?connection=${String(other)}&team=ABC_D`),
      ).toEqual(linearWording);
    }
    expect(
      await options(cookie, id, `?connection=${String(linear + 100)}&team=ABC`),
    ).toEqual({
      status: 404,
      body: {
        error: 'CONNECTION_NOT_FOUND',
        message: 'No connection has this id.',
        field: 'connection',
      },
    });
    expect(calls).toHaveLength(0);
  });

  it('answers NO_SECRET_KEY, then KEY_UNREADABLE for the connection token', async () => {
    const { cookie, id, connection, calls } = await setUpJira();
    h.secretKey = undefined;
    expect(
      await options(cookie, id, `?connection=${String(connection)}`),
    ).toEqual(
      refused(
        'NO_SECRET_KEY',
        'No secret key: set FACTORYDECK_SECRET_KEY',
        503,
      ),
    );
    h.secretKey = SECRET;
    await h.db
      .update(trackerConnection)
      .set({ tokenCiphertext: 'v1:broken' })
      .where(eq(trackerConnection.id, connection));
    expect(
      await options(cookie, id, `?connection=${String(connection)}`),
    ).toEqual({
      status: 422,
      body: {
        error: 'KEY_UNREADABLE',
        message: 'The API key cannot be decrypted: set it again.',
        field: 'token',
      },
    });
    expect(calls).toHaveLength(0);
  });

  it("answers Jira's refusals on each request, stopping at the first, then NO_TEAM", async () => {
    const { cookie, id, connection } = await setUpJira();
    const BAD_TOKEN = refused(
      'BAD_TOKEN',
      'Jira refused this email and API token.',
    );
    const RATE_LIMITED = refused(
      'RATE_LIMITED',
      "Jira's rate limit is reached; try again in a few minutes.",
    );
    const UNREACHABLE = refused(
      'TRACKER_UNREACHABLE',
      'Jira did not answer.',
      503,
    );
    const NO_TEAM = refused(
      'NO_TEAM',
      'Jira has no project ABC that this account can read.',
    );
    for (const [path, sent] of [
      [SEARCH, 1],
      [LABELS, 2],
      [STATUSES, 3],
    ] as const) {
      for (const [status, expected] of [
        [401, BAD_TOKEN],
        [429, RATE_LIMITED],
        [302, UNREACHABLE],
        [500, UNREACHABLE],
        [404, path === STATUSES ? NO_TEAM : UNREACHABLE],
        [403, path === STATUSES ? NO_TEAM : UNREACHABLE],
      ] as const) {
        const calls = useFakeJira({
          ...JIRA_DATA,
          answers: { [path]: status },
        });
        expect(
          await options(cookie, id, `?connection=${String(connection)}`),
        ).toEqual(expected);
        expect(calls).toHaveLength(sent);
      }
    }
  });

  it('answers TRACKER_UNREACHABLE for a network error or a 200 that is not a page or holds a malformed item', async () => {
    const { cookie, id, connection } = await setUpJira();
    const fake = fakeJira(JIRA_DATA);
    const UNREACHABLE = refused(
      'TRACKER_UNREACHABLE',
      'Jira did not answer.',
      503,
    );
    const broken = (path: string, body: string | undefined) => {
      h.jira = (request) => {
        if (request.path !== path) return fake(request);
        if (body === undefined)
          return Promise.reject(new TypeError('fetch failed'));
        return Promise.resolve({ status: 200, headers: {}, body });
      };
    };
    for (const [path, body] of [
      [SEARCH, undefined],
      [SEARCH, '{"values":[]}'],
      [SEARCH, '{"isLast":true}'],
      [SEARCH, '{"values":[{"key":"ABC"}],"isLast":true}'],
      [SEARCH, '{"values":["ABC"],"isLast":true}'],
      [LABELS, '{"values":["backend",7],"isLast":true}'],
      [LABELS, 'not json'],
      [STATUSES, '[{"statuses":[{"name":"Ready"}]}]'],
      [STATUSES, '{}'],
    ] as const) {
      broken(path, body);
      expect(
        await options(cookie, id, `?connection=${String(connection)}`),
      ).toEqual(UNREACHABLE);
    }
  });
});
