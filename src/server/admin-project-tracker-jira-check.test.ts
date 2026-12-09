import { describe, expect, it } from 'vitest';
import type { JiraTransport } from '../trackers/jira.ts';
import {
  JIRA_DATA,
  JIRA_STATES,
  STATUSES,
  pathsOf,
  setFactory,
  setUpJira,
} from '../test/project-tracker-jira.ts';
import { putTracker, refused, storedProject } from '../test/project-tracker.ts';
import { h, useHarness } from '../test/team-status.ts';
import { useFakeJira } from '../test/trackers.ts';

useHarness();

function missing(message: string, states: [string, string][]): unknown {
  return {
    status: 422,
    body: {
      error: 'MISSING_STATES',
      message,
      missing: states.map(([key, name]) => ({ key, name })),
    },
  };
}

describe('the check of PUT with a Jira connection', () => {
  it('refuses a factory.yml that does not set tracker.kind to jira, before Jira', async () => {
    const notJira = refused(
      'FACTORY_NOT_JIRA',
      'docs/agents/factory.yml does not set tracker.kind to jira.',
    );
    const { cookie, id, connection, calls } = await setUpJira({
      kind: 'linear',
      team: 'OPS',
    });
    expect(await putTracker(cookie, id, { connection })).toEqual(notJira);
    await setFactory({ trackerKind: null });
    expect(await putTracker(cookie, id, { connection })).toEqual(notJira);
    expect(calls).toHaveLength(0);
  });

  it('refuses a key other than tracker.team, compared upper-cased, before Jira', async () => {
    const { cookie, id, connection, calls } = await setUpJira({
      team: 'OPS',
      label: 'web',
    });
    expect(await putTracker(cookie, id, { connection })).toEqual(
      refused(
        'TEAM_MISMATCH',
        'docs/agents/factory.yml sets tracker.team to OPS, not ABC.',
      ),
    );
    expect(calls).toHaveLength(0);
  });

  it('accepts tracker.team in another case', async () => {
    const { cookie, id, connection } = await setUpJira({ team: 'abc' });
    expect(await putTracker(cookie, id, { connection })).toMatchObject({
      status: 200,
      body: { effectiveTeam: 'ABC' },
    });
  });

  it('refuses a label other than tracker.label, or none, compared exactly, before Jira', async () => {
    const { cookie, id, connection, calls } = await setUpJira({
      label: 'web',
      project: 'Web app',
    });
    expect(await putTracker(cookie, id, { connection })).toEqual(
      refused(
        'LABEL_MISMATCH',
        'docs/agents/factory.yml sets tracker.label to web, not no label.',
      ),
    );
    expect(await putTracker(cookie, id, { connection, label: 'Web' })).toEqual(
      refused(
        'LABEL_MISMATCH',
        'docs/agents/factory.yml sets tracker.label to web, not Web.',
      ),
    );
    expect(await putTracker(cookie, id, { connection, label: 'web' })).toEqual(
      refused(
        'PROJECT_MISMATCH',
        'docs/agents/factory.yml sets tracker.project, which Jira trackers do not use.',
      ),
    );
    expect(calls).toHaveLength(0);
  });

  it('refuses a Jira project the account cannot read, on a 404 or a 403', async () => {
    const { cookie, id, connection, calls } = await setUpJira();
    expect(await putTracker(cookie, id, { connection, team: 'QA' })).toEqual(
      refused('NO_TEAM', 'Jira has no project QA that this account can read.'),
    );
    expect(pathsOf(calls)).toEqual(['/rest/api/3/project/QA/statuses']);
    useFakeJira({ ...JIRA_DATA, answers: { [STATUSES]: 403 } });
    expect(await putTracker(cookie, id, { connection })).toEqual(
      refused('NO_TEAM', 'Jira has no project ABC that this account can read.'),
    );
  });

  it('refuses flow states and a done status the Jira project lacks, in the order of the labels then done', async () => {
    const { cookie, id, connection } = await setUpJira({ done: 'Closed' });
    expect(await putTracker(cookie, id, { connection })).toEqual(
      missing('Jira project ABC has no status for: Closed.', [
        ['done', 'Closed'],
      ]),
    );
    expect(await putTracker(cookie, id, { connection, team: 'OPS' })).toEqual(
      missing('Jira project OPS has no status for: Needs spec, Blocked.', [
        ['needs_spec', 'Needs spec'],
        ['blocked', 'Blocked'],
      ]),
    );
    expect((await storedProject(id))?.trackerConnectionId).toBeNull();
  });

  it('looks for no done status when tracker.done is not set, and counts a status of one issue type', async () => {
    const { cookie, id, connection } = await setUpJira({
      done: null,
      states: {
        ready: 'Ready',
        working: 'In Progress',
        needs_spec: 'Ready',
        review: 'In Review',
        blocked: 'In Progress',
      },
    });
    expect(
      await putTracker(cookie, id, { connection, team: 'OPS' }),
    ).toMatchObject({ status: 200, body: { effectiveTeam: 'OPS' } });
    await setFactory({ stageLabels: JIRA_STATES });
    expect(await putTracker(cookie, id, { connection })).toMatchObject({
      status: 200,
      body: { effectiveTeam: 'ABC' },
    });
  });
});

describe('Jira answers to the check', () => {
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

  it('maps 401, 429 and any other status, a redirect included', async () => {
    const { cookie, id, connection } = await setUpJira();
    for (const [status, expected] of [
      [401, BAD_TOKEN],
      [429, RATE_LIMITED],
      [302, UNREACHABLE],
      [500, UNREACHABLE],
      [400, UNREACHABLE],
    ] as const) {
      useFakeJira({ ...JIRA_DATA, answers: { [STATUSES]: status } });
      expect(await putTracker(cookie, id, { connection })).toEqual(expected);
    }
    expect((await storedProject(id))?.trackerConnectionId).toBeNull();
  });

  it('answers TRACKER_UNREACHABLE for a network error or a 200 that is not the statuses', async () => {
    const { cookie, id, connection } = await setUpJira();
    const answering =
      (body: string): JiraTransport =>
      () =>
        Promise.resolve({ status: 200, headers: {}, body });
    for (const transport of [
      (() => Promise.reject(new TypeError('fetch failed'))) as JiraTransport,
      answering('not json'),
      answering('{"statuses":[]}'),
      answering('[{"statuses":{}}]'),
      answering('[{"statuses":[{"id":"1"}]}]'),
    ]) {
      h.jira = transport;
      expect(await putTracker(cookie, id, { connection })).toEqual(UNREACHABLE);
    }
    h.jira = () =>
      Promise.resolve({
        status: 200,
        headers: {},
        body: JSON.stringify([
          { statuses: [] },
          {
            statuses: ['Ready', 'In Progress', 'Needs spec', 'In Review'].map(
              (name) => ({ name }),
            ),
          },
          { statuses: [{ name: 'Blocked' }, { name: 'Done' }] },
        ]),
      });
    expect(await putTracker(cookie, id, { connection })).toMatchObject({
      status: 200,
    });
  });
});
