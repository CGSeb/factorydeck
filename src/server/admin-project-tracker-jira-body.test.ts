import { eq } from 'drizzle-orm';
import { describe, expect, it } from 'vitest';
import { trackerConnection } from '../db/schema.ts';
import { pathsOf, setUpJira } from '../test/project-tracker-jira.ts';
import { invalid, putTracker, refused } from '../test/project-tracker.ts';
import { h, useHarness } from '../test/team-status.ts';
import { SECRET, created, useFakeLinear } from '../test/trackers.ts';

useHarness();

describe('the body of PUT with a Jira connection', () => {
  it('uses the Jira wordings on team, project, label and token, in that order', async () => {
    const { cookie, id, connection, calls } = await setUpJira();
    const put = (body: Record<string, unknown>) =>
      putTracker(cookie, id, { connection, ...body });
    expect(await put({ team: '  ' })).toEqual(
      invalid('team', 'Project key is required'),
    );
    expect(await put({ team: 'abc_d', project: 'x' })).toEqual(
      invalid('team', 'Jira project keys with an underscore are not supported'),
    );
    expect(await put({ team: '1AB' })).toEqual(
      invalid('team', 'Project key must be a Jira project key, such as ABC'),
    );
    expect(await put({ team: 5 })).toEqual(
      invalid('team', 'Team must be text or null'),
    );
    for (const project of ['project-web', 7, '']) {
      expect(await put({ project, label: 'a b' })).toEqual(
        invalid('project', 'Jira trackers have no project filter'),
      );
    }
    expect(await put({ label: 'x'.repeat(81) })).toEqual(
      invalid('label', 'Label must be text of 1 to 80 characters, or null'),
    );
    for (const label of ['two words', ' a\tb ', 'a b']) {
      expect(await put({ label, token: 'x' })).toEqual(
        invalid('label', 'Jira labels cannot contain spaces'),
      );
    }
    expect(await put({ token: 'jira_api_other' })).toEqual(
      invalid(
        'token',
        "Jira trackers use their connection's email and API token",
      ),
    );
    expect(await put({ token: 7 })).toEqual(
      invalid('token', 'Token must be text or null'),
    );
    expect(calls).toHaveLength(0);
    expect(await put({ project: null, token: null })).toMatchObject({
      status: 200,
    });
  });

  it('lets a one-letter key through the body and refuses it as NO_TEAM', async () => {
    const { cookie, id, connection, calls } = await setUpJira();
    expect(await putTracker(cookie, id, { connection, team: 'a' })).toEqual(
      refused('NO_TEAM', 'Jira has no project A that this account can read.'),
    );
    expect(pathsOf(calls)).toEqual(['/rest/api/3/project/A/statuses']);
  });

  it("answers a team that is not a key before CONNECTION_NOT_FOUND, with Linear's wording for an unknown id", async () => {
    const { cookie, id, connection } = await setUpJira();
    expect(
      await putTracker(cookie, id, {
        connection: connection + 100,
        team: 'a_b',
      }),
    ).toEqual(
      invalid(
        'team',
        'Team must be a team key: a capital letter, then up to 9 capital letters or digits',
      ),
    );
    expect(
      await putTracker(cookie, id, {
        connection: connection + 100,
        project: 'x',
      }),
    ).toEqual({
      status: 404,
      body: {
        error: 'CONNECTION_NOT_FOUND',
        message: 'No connection has this id.',
        field: 'connection',
      },
    });
    useFakeLinear();
    const linear = await created(cookie);
    expect(
      await putTracker(cookie, id, { connection: linear, team: 'a_b' }),
    ).toEqual(
      invalid(
        'team',
        'Team must be a team key: a capital letter, then up to 9 capital letters or digits',
      ),
    );
    expect(await putTracker(cookie, id, { connection, team: 'a_b' })).toEqual(
      invalid('team', 'Jira project keys with an underscore are not supported'),
    );
  });

  it('answers NO_SECRET_KEY, then KEY_UNREADABLE for the connection token', async () => {
    const { cookie, id, connection, calls } = await setUpJira();
    await h.db
      .update(trackerConnection)
      .set({ tokenCiphertext: 'v1:broken' })
      .where(eq(trackerConnection.id, connection));
    h.secretKey = undefined;
    expect(await putTracker(cookie, id, { connection })).toEqual(
      refused(
        'NO_SECRET_KEY',
        'No secret key: set FACTORYDECK_SECRET_KEY',
        503,
      ),
    );
    h.secretKey = SECRET;
    expect(await putTracker(cookie, id, { connection })).toEqual({
      status: 422,
      body: {
        error: 'KEY_UNREADABLE',
        message: 'The API key cannot be decrypted: set it again.',
        field: 'token',
      },
    });
    expect(calls).toHaveLength(0);
  });
});
