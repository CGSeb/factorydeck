import { describe, expect, it } from 'vitest';
import type { LinearAnswer } from '../trackers/linear.ts';
import {
  LINEAR_STATES,
  collectedProject,
  putTracker,
  refused,
  setUp,
  storedProject,
} from '../test/project-tracker.ts';
import { h, useHarness } from '../test/team-status.ts';

useHarness();

describe('the check of PUT with a connection', () => {
  it('refuses a factory.yml that does not set tracker.kind to linear, before Linear', async () => {
    const { cookie, id, connection, calls } = await setUp({ kind: null });
    const jira = await collectedProject(
      { kind: 'jira' },
      'Jira',
      'github.com/example-org/jira',
    );
    const notLinear = refused(
      'FACTORY_NOT_LINEAR',
      'docs/agents/factory.yml does not set tracker.kind to linear.',
    );
    expect(await putTracker(cookie, id, { connection })).toEqual(notLinear);
    expect(await putTracker(cookie, jira, { connection })).toEqual(notLinear);
    expect(calls).toHaveLength(1);
  });

  it('refuses a team other than tracker.team, compared upper-cased, before Linear', async () => {
    const { cookie, id, connection, calls } = await setUp({ team: 'ops' });
    expect(await putTracker(cookie, id, { connection })).toEqual(
      refused(
        'TEAM_MISMATCH',
        'docs/agents/factory.yml sets tracker.team to ops, not ENG.',
      ),
    );
    expect(calls).toHaveLength(1);
    expect(
      await putTracker(cookie, id, { connection, team: 'OPS' }),
    ).toMatchObject({ status: 200, body: { effectiveTeam: 'OPS' } });
  });

  it('refuses a label other than tracker.label, or none, before Linear', async () => {
    const { cookie, id, connection, calls } = await setUp({ label: 'web' });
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
    expect(calls).toHaveLength(1);
    expect(
      await putTracker(cookie, id, { connection, label: 'web' }),
    ).toMatchObject({ status: 200 });
  });

  it('takes any team, project and label when factory.yml names none', async () => {
    const { cookie, id, connection } = await setUp();
    expect(
      await putTracker(cookie, id, {
        connection,
        team: 'OPS',
        label: 'factory',
      }),
    ).toMatchObject({ status: 200, body: { effectiveTeam: 'OPS' } });
  });

  it('refuses a team Linear does not have', async () => {
    const { cookie, id, connection } = await setUp();
    expect(await putTracker(cookie, id, { connection, team: 'QA' })).toEqual(
      refused('NO_TEAM', 'Linear has no team QA that this key can read.'),
    );
  });

  it('refuses a project the team does not have', async () => {
    const { cookie, id, connection } = await setUp();
    expect(
      await putTracker(cookie, id, {
        connection,
        team: 'OPS',
        project: 'project-web',
      }),
    ).toEqual(
      refused('NO_PROJECT', 'Linear team OPS has no project project-web.'),
    );
  });

  it('refuses a project whose name is not tracker.project, or none', async () => {
    const { cookie, id, connection } = await setUp({ project: 'Mobile app' });
    expect(
      await putTracker(cookie, id, { connection, project: 'project-web' }),
    ).toEqual(
      refused(
        'PROJECT_MISMATCH',
        'docs/agents/factory.yml sets tracker.project to Mobile app, not Web app.',
      ),
    );
    expect(await putTracker(cookie, id, { connection })).toEqual(
      refused(
        'PROJECT_MISMATCH',
        'docs/agents/factory.yml sets tracker.project to Mobile app, not no project.',
      ),
    );
    const named = await collectedProject(
      { project: 'Web app' },
      'Named',
      'github.com/example-org/named',
    );
    expect(
      await putTracker(cookie, named, { connection, project: 'project-web' }),
    ).toMatchObject({
      status: 200,
      body: { project: { id: 'project-web', name: 'Web app' } },
    });
  });

  it('refuses a label of another team or of no team, and takes a workspace label', async () => {
    const { cookie, id, connection } = await setUp();
    expect(
      await putTracker(cookie, id, { connection, team: 'OPS', label: 'web' }),
    ).toEqual(refused('NO_LABEL', 'Linear has no label web.'));
    expect(
      await putTracker(cookie, id, { connection, label: 'missing' }),
    ).toEqual(refused('NO_LABEL', 'Linear has no label missing.'));
    expect(
      await putTracker(cookie, id, {
        connection,
        team: 'OPS',
        label: 'factory',
      }),
    ).toMatchObject({ status: 200 });
  });

  it('refuses the flow states the team lacks, by status name, once each', async () => {
    const { cookie, id, connection } = await setUp({
      states: {
        ...LINEAR_STATES,
        needs_spec: 'Needs spec',
        blocked: 'Blocked',
        review: 'Blocked',
      },
    });
    expect(await putTracker(cookie, id, { connection })).toEqual({
      status: 422,
      body: {
        error: 'MISSING_STATES',
        message: 'Linear team ENG has no status for: Needs spec, Blocked.',
        missing: [
          { key: 'needs_spec', name: 'Needs spec' },
          { key: 'review', name: 'Blocked' },
          { key: 'blocked', name: 'Blocked' },
        ],
      },
    });
  });

  it('refuses tracker.done when the team lacks it, and takes two flow states of one status', async () => {
    const { cookie, id, connection } = await setUp({
      done: 'Shipped',
      states: { ...LINEAR_STATES, working: 'Todo' },
    });
    expect(await putTracker(cookie, id, { connection })).toEqual({
      status: 422,
      body: {
        error: 'MISSING_STATES',
        message: 'Linear team ENG has no status for: Shipped.',
        missing: [{ key: 'done', name: 'Shipped' }],
      },
    });
  });

  it('answers the refusals of Linear as for connections', async () => {
    const { cookie, id, connection } = await setUp();
    expect(
      await putTracker(cookie, id, { connection, token: 'lin_api_wrong' }),
    ).toEqual(refused('BAD_TOKEN', 'Linear refused this API key.'));
    const answers: LinearAnswer[] = [
      { status: 429, headers: {}, body: {} },
      { status: 500, headers: {}, body: {} },
      { status: 200, headers: {}, body: { data: { viewer: { id: 'u' } } } },
    ];
    const expected = [
      refused(
        'RATE_LIMITED',
        "Linear's rate limit is reached; try again in a few minutes.",
      ),
      refused('TRACKER_UNREACHABLE', 'Linear did not answer.', 503),
      refused('TRACKER_UNREACHABLE', 'Linear did not answer.', 503),
    ];
    for (const [index, answer] of answers.entries()) {
      h.linear = () => Promise.resolve(answer);
      expect(await putTracker(cookie, id, { connection })).toEqual(
        expected[index],
      );
    }
    h.linear = () => Promise.reject(new Error('offline'));
    expect(await putTracker(cookie, id, { connection })).toEqual(
      refused('TRACKER_UNREACHABLE', 'Linear did not answer.', 503),
    );
    expect(await storedProject(id)).toMatchObject({
      trackerConnectionId: null,
      trackerChanges: 0,
    });
  });
});
