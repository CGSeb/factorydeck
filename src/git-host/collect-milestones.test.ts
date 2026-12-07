import { join } from 'node:path';
import { eq } from 'drizzle-orm';
import { describe, expect, it } from 'vitest';
import {
  gitHostIssue,
  gitHostMilestone,
  gitHostProject,
} from '../db/schema.ts';
import {
  type FakeGitHostData,
  writeFakeGitHostData,
} from '../demo/fake-git-host.ts';
import { fakeCollectionInProcess } from '../demo/fake-git-host-token.ts';
import {
  T0,
  T1,
  T2,
  addProject,
  calls,
  ghIssue,
  remoteOfRoot,
} from '../test/git-host.ts';
import { githubData, outcomeContext } from '../test/outcome.ts';
import { collect } from './collect.ts';
import { lookupMilestones, projectMilestones } from './issue-milestones.ts';

const ctx = outcomeContext();

function ghMilestone(
  number: number,
  title: string,
  extra: Record<string, unknown> = {},
): Record<string, unknown> {
  return { number, title, state: 'open', due_on: null, ...extra };
}

function withMilestone(number: number, milestone: number | null) {
  return ghIssue(number, T1, {
    milestone:
      milestone === null
        ? null
        : { number: milestone, title: `Milestone ${String(milestone)}` },
  });
}

async function collectNow(): Promise<void> {
  const result = await collect(ctx.db(), {
    ...fakeCollectionInProcess(),
    now: () => new Date(T2),
  });
  expect(result.failures).toEqual([]);
}

async function storedMilestones(): Promise<unknown[]> {
  return (
    await ctx
      .db()
      .select({
        id: gitHostMilestone.id,
        title: gitHostMilestone.title,
        state: gitHostMilestone.state,
        dueOn: gitHostMilestone.dueOn,
      })
      .from(gitHostMilestone)
  ).sort((a, b) => a.id - b.id);
}

describe('collecting the milestones of a GitHub repository', () => {
  it('stores every milestone, open and closed, on every page, and the milestone of each issue', async () => {
    const many = Array.from({ length: 101 }, (_, index) =>
      ghMilestone(index + 10, `Sprint ${String(index + 10)}`, {
        state: 'closed',
      }),
    );
    const root = await addProject(
      ctx.db(),
      ctx.work(),
      'app',
      githubData([withMilestone(1, 1), withMilestone(2, null)], [], {
        milestones: [
          ghMilestone(1, '2.1', { due_on: '2026-12-15T08:00:00Z' }),
          ghMilestone(2, '2.0', { state: 'closed' }),
          ...many,
        ],
      }),
    );
    await collectNow();
    const stored = await storedMilestones();
    expect(stored).toHaveLength(103);
    expect(stored.slice(0, 3)).toEqual([
      { id: 1, title: '2.1', state: 'open', dueOn: '2026-12-15' },
      { id: 2, title: '2.0', state: 'closed', dueOn: null },
      { id: 10, title: 'Sprint 10', state: 'closed', dueOn: null },
    ]);
    const issues = await ctx
      .db()
      .select({
        number: gitHostIssue.number,
        milestone: gitHostIssue.milestone,
      })
      .from(gitHostIssue)
      .orderBy(gitHostIssue.number);
    expect(issues).toEqual([
      { number: 1, milestone: 1 },
      { number: 2, milestone: null },
    ]);
    const lookup = await lookupMilestones(ctx.db(), [
      { project: root, reference: '1' },
      { project: root, reference: '2' },
    ]);
    expect(lookup({ project: root, reference: '1' })).toEqual({
      title: '2.1',
      state: 'open',
      dueOn: '2026-12-15',
    });
    expect(lookup({ project: root, reference: '2' })).toBeNull();
    const milestoneCalls = (await calls(root))
      .map((call) => call.args.join(' '))
      .filter((args) => args.includes('/milestones'));
    expect(milestoneCalls).toEqual([
      'api repos/example-org/example-app/milestones?state=all&per_page=100&page=1',
      'api repos/example-org/example-app/milestones?state=all&per_page=100&page=2',
    ]);
  });

  it('shows a renamed, closed, reopened, rescheduled or deleted milestone at the next run, with no issue update', async () => {
    const data: FakeGitHostData = githubData(
      [1, 2, 3, 4].map((number) => withMilestone(number, number)),
      [],
      {
        milestones: [
          ghMilestone(1, '2.1'),
          ghMilestone(2, '2.2', { due_on: '2026-12-01T00:00:00Z' }),
          ghMilestone(3, '2.3'),
          ghMilestone(4, '2.0', { state: 'closed' }),
        ],
      },
    );
    const root = await addProject(ctx.db(), ctx.work(), 'app', data);
    await collectNow();
    await writeFakeGitHostData(root, {
      ...data,
      milestones: [
        ghMilestone(1, '2.1 final', { state: 'closed' }),
        ghMilestone(2, '2.2', { due_on: '2026-12-20T00:00:00Z' }),
        ghMilestone(4, '2.0'),
      ],
      log: join(root, 'calls.log'),
    });
    await collectNow();
    expect(
      (await calls(root))
        .filter((call) => call.args[0] !== 'api')
        .at(-1)
        ?.args.join(' '),
    ).toContain('updated:');
    expect(await storedMilestones()).toEqual([
      { id: 1, title: '2.1 final', state: 'closed', dueOn: null },
      { id: 2, title: '2.2', state: 'open', dueOn: '2026-12-20' },
      { id: 4, title: '2.0', state: 'open', dueOn: null },
    ]);
    const keys = [1, 2, 3, 4].map((number) => ({
      project: root,
      reference: String(number),
    }));
    const lookup = await lookupMilestones(ctx.db(), keys);
    expect(keys.map(lookup)).toEqual([
      { title: '2.1 final', state: 'closed', dueOn: null },
      { title: '2.2', state: 'open', dueOn: '2026-12-20' },
      null,
      { title: '2.0', state: 'open', dueOn: null },
    ]);
    const [deleted] = await ctx
      .db()
      .select({ milestone: gitHostIssue.milestone })
      .from(gitHostIssue)
      .where(eq(gitHostIssue.number, 3));
    expect(deleted?.milestone).toBe(3);
  });

  it('reads a project collected before the milestones once again in full', async () => {
    const root = await addProject(
      ctx.db(),
      ctx.work(),
      'app',
      githubData([withMilestone(1, 1)], [], {
        milestones: [ghMilestone(1, '2.1')],
      }),
    );
    const remote = await remoteOfRoot(ctx.db(), root);
    await ctx
      .db()
      .insert(gitHostProject)
      .values({
        remote,
        gitHost: 'github',
        repository: remote.toLowerCase(),
        syncedFrom: new Date(T2),
        stageLabels: {
          ready: 'agent:ready',
          working: 'agent:working',
          needs_spec: 'agent:needs-spec',
          review: 'agent:review',
          blocked: 'agent:blocked',
        },
        autoMerge: true,
        historyRead: true,
        fixRead: true,
        stateEventsRead: true,
        bodyClosesRead: true,
      });
    await collectNow();
    const [first] = await calls(root);
    expect(first?.args.join(' ')).not.toContain('updated:');
    const [state] = await ctx
      .db()
      .select({ read: gitHostProject.milestonesRead })
      .from(gitHostProject);
    expect(state?.read).toBe(true);
    expect(await projectMilestones(ctx.db(), root)).toEqual([
      { title: '2.1', state: 'open', dueOn: null },
    ]);
  });
});

describe('collecting the milestones of a GitLab project', () => {
  it('stores project and group milestones, with active read as open', async () => {
    const root = await addProject(ctx.db(), ctx.work(), 'api', {
      host: 'gitlab',
      repository: 'example-group/example-api',
      issues: [
        {
          iid: 7,
          title: 'Add refunds',
          state: 'opened',
          labels: [],
          web_url: 'https://gitlab.com/example-group/example-api/-/issues/7',
          created_at: T0,
          closed_at: null,
          updated_at: T1,
          milestone: { id: 501, iid: 1, group_id: 9, title: 'Q1' },
        },
      ],
      requests: [],
      milestones: [
        { id: 401, iid: 1, project_id: 1, title: '1.0', state: 'closed' },
        {
          id: 501,
          iid: 1,
          group_id: 9,
          title: 'Q1',
          state: 'active',
          due_date: '2026-03-31',
        },
      ],
    });
    await collectNow();
    expect(await storedMilestones()).toEqual([
      { id: 401, title: '1.0', state: 'closed', dueOn: null },
      { id: 501, title: 'Q1', state: 'open', dueOn: '2026-03-31' },
    ]);
    const lookup = await lookupMilestones(ctx.db(), [
      { project: root, reference: '7' },
    ]);
    expect(lookup({ project: root, reference: '7' })).toEqual({
      title: 'Q1',
      state: 'open',
      dueOn: '2026-03-31',
    });
    expect(
      (await calls(root))
        .map((call) => call.args.join(' '))
        .filter((args) => args.includes('/milestones')),
    ).toEqual([
      'api projects/example-group%2Fexample-api/milestones?include_ancestors=true&per_page=100&page=1',
    ]);
  });
});
