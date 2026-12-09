import { describe, expect, it } from 'vitest';
import { START } from '../test/auth-app.ts';
import {
  JIRA_DATA,
  JIRA_FACTORY,
  JIRA_STATES,
  STATUSES,
  pathsOf,
  setFactory,
  setUpJira,
} from '../test/project-tracker-jira.ts';
import {
  LINEAR_STATES,
  addJob,
  addProject,
  collectedRows,
  getTracker,
  putTracker,
  refused,
  storedProject,
  withIssues,
} from '../test/project-tracker.ts';
import { useHarness } from '../test/team-status.ts';
import {
  GOOD_KEY,
  JIRA_EMAIL,
  JIRA_TOKEN,
  TRACKERS,
  asManager,
  call,
  created,
  createdJira,
  useFakeJira,
  useFakeLinear,
} from '../test/trackers.ts';

useHarness();

describe('PUT /api/admin/projects/<id>/tracker with a Jira connection', () => {
  it('stores the project key and label, checked with the connection credentials only', async () => {
    const { cookie, id, connection, calls } = await setUpJira();
    const answer = await putTracker(cookie, id, {
      connection,
      team: ' abc ',
      project: null,
      label: ' factory ',
      token: null,
      other: 1,
    });
    expect(answer).toEqual({
      status: 200,
      body: {
        status: 'ok',
        refreshSeconds: 10,
        connection: {
          id: connection,
          name: 'Acme Jira',
          kind: 'jira',
          site: 'https://example.atlassian.net',
        },
        team: 'ABC',
        effectiveTeam: 'ABC',
        project: null,
        label: 'factory',
        ownToken: null,
        factory: JIRA_FACTORY,
        unclosed: [],
      },
    });
    expect(pathsOf(calls)).toEqual([STATUSES]);
    expect(calls[0]).toMatchObject({
      site: 'https://example.atlassian.net',
      email: JIRA_EMAIL,
      token: JIRA_TOKEN,
      method: 'GET',
    });
    expect(await getTracker(cookie, id)).toEqual(answer);
    expect(await storedProject(id)).toMatchObject({
      trackerConnectionId: connection,
      trackerTeam: 'ABC',
      trackerLabel: 'factory',
      trackerProjectId: null,
      trackerProjectName: null,
      trackerTokenCiphertext: null,
      trackerTokenSetAt: null,
      trackerTokenSetBy: null,
    });
  });

  it('answers the tickets FactoryDeck could not close as unclosed', async () => {
    const { cookie, id, connection } = await setUpJira();
    expect(
      await putTracker(cookie, id, { connection, token: null }),
    ).toMatchObject({ status: 200, body: { unclosed: [] } });
    await setFactory({ trackerUnclosed: ['ABC-3', 'ABC-12'] });
    expect(await getTracker(cookie, id)).toMatchObject({
      status: 200,
      body: { unclosed: ['ABC-3', 'ABC-12'] },
    });
  });

  it("stores no key and no label as the connection's default project and any label", async () => {
    const { cookie, id, connection, calls } = await setUpJira();
    expect(await putTracker(cookie, id, { connection })).toMatchObject({
      status: 200,
      body: { team: null, effectiveTeam: 'ABC', label: null, project: null },
    });
    expect(pathsOf(calls)).toEqual([STATUSES]);
    expect(await storedProject(id)).toMatchObject({
      trackerTeam: null,
      trackerLabel: null,
    });
    expect(
      await putTracker(cookie, id, { connection, team: 'ops', label: null }),
    ).toEqual({
      status: 422,
      body: {
        error: 'MISSING_STATES',
        message:
          'Jira project OPS has no status for: Needs spec, Blocked, Done.',
        missing: [
          { key: 'needs_spec', name: 'Needs spec' },
          { key: 'blocked', name: 'Blocked' },
          { key: 'done', name: 'Done' },
        ],
      },
    });
  });

  it('saves a label no ticket carries, without reading the labels', async () => {
    const { cookie, id, connection, calls } = await setUpJira();
    expect(
      await putTracker(cookie, id, { connection, label: 'never-used' }),
    ).toMatchObject({ status: 200, body: { label: 'never-used' } });
    expect(pathsOf(calls)).toEqual([STATUSES]);
  });

  it('is a tracker change from a Linear tracker, and removes its own key', async () => {
    useFakeLinear();
    useFakeJira(JIRA_DATA);
    const cookie = await asManager();
    const linear = await created(cookie);
    const jira = await createdJira(cookie);
    const id = await addProject();
    await withIssues();
    await setFactory({ trackerKind: 'linear', stageLabels: LINEAR_STATES });
    expect(
      await putTracker(cookie, id, { connection: linear, token: GOOD_KEY }),
    ).toMatchObject({
      status: 200,
      body: { ownToken: { setBy: { name: 'Ada' } } },
    });
    await setFactory({ syncedFrom: START });
    await setFactory({ trackerKind: 'jira', stageLabels: JIRA_STATES });
    expect(await putTracker(cookie, id, { connection: jira })).toMatchObject({
      status: 200,
      body: { connection: { kind: 'jira' }, ownToken: null },
    });
    expect(await storedProject(id)).toMatchObject({
      trackerChanges: 2,
      trackerTokenCiphertext: null,
      trackerTokenSetAt: null,
      trackerTokenSetBy: null,
    });
    expect(await collectedRows()).toEqual({
      issues: 0,
      milestones: 0,
      syncedFrom: null,
    });
  });

  it('answers JOBS_RUNNING and NOT_COLLECTED for a Jira tracker', async () => {
    const { cookie, id, connection, calls } = await setUpJira();
    await addJob(id, 'queued');
    expect(await putTracker(cookie, id, { connection })).toEqual(
      refused(
        'JOBS_RUNNING',
        "Wait for the project's queued and running jobs to end.",
        409,
      ),
    );
    const fresh = await addProject('Fresh', 'github.com/example-org/fresh');
    expect(await putTracker(cookie, fresh, { connection })).toEqual(
      refused(
        'NOT_COLLECTED',
        'Collect the project once before choosing its tracker.',
        409,
      ),
    );
    expect(calls).toHaveLength(0);
  });

  it('refuses the removal of a Jira connection a project uses, and sets it back to the git host', async () => {
    const { cookie, id, connection } = await setUpJira();
    expect(await putTracker(cookie, id, { connection })).toMatchObject({
      status: 200,
    });
    expect(
      await call('DELETE', `${TRACKERS}/${String(connection)}`, cookie),
    ).toEqual({
      status: 409,
      body: {
        error: 'CONNECTION_IN_USE',
        message: 'Projects use this connection: Shop.',
        projects: [{ slug: 'shop', name: 'Shop' }],
      },
    });
    expect(
      await call('PATCH', `${TRACKERS}/${String(connection)}`, cookie, {
        team: 'OPS',
      }),
    ).toEqual({
      status: 409,
      body: {
        error: 'DEFAULT_TEAM_IN_USE',
        message: "Projects use the connection's default Jira project: Shop.",
        projects: [{ slug: 'shop', name: 'Shop' }],
      },
    });
    expect(await putTracker(cookie, id, { connection: null })).toMatchObject({
      status: 200,
      body: { connection: null, team: null, label: null },
    });
  });
});
