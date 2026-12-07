import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { gitHostIssue, gitHostProject } from '../db/schema.ts';
import {
  type FakeGitHostData,
  writeFakeGitHostData,
} from '../demo/fake-git-host.ts';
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
import { blockerHelpers } from '../test/blockers.ts';

const ctx = outcomeContext();
const { collectNow, storedBlockers, blockerCalls } = blockerHelpers(ctx);

const REPOSITORY_ID = 'R_app';

function ghBlocker(number: number, repositoryId: unknown = REPOSITORY_ID) {
  return { number, repository: { id: repositoryId } };
}

function closedIssue(number: number, updatedAt = T1) {
  return ghIssue(number, updatedAt, { state: 'CLOSED', closedAt: updatedAt });
}

describe('collecting the blockers of GitHub issues', () => {
  it('stores the blockers of every issue, open and closed, of the same repository on a full read', async () => {
    const root = await addProject(
      ctx.db(),
      ctx.work(),
      'app',
      githubData(
        [ghIssue(1, T1), closedIssue(2), ghIssue(3, T1), ghIssue(4, T1)],
        [],
        {
          repositoryId: REPOSITORY_ID,
          blockedBy: {
            '1': [
              ghBlocker(3),
              ghBlocker(2),
              ghBlocker(3),
              ghBlocker(1),
              ghBlocker(4, 'R_other'),
              { number: 4 },
              ghBlocker(9),
            ],
            '2': [ghBlocker(3)],
          },
        },
      ),
    );
    await collectNow();
    expect(await storedBlockers()).toEqual({
      1: [2, 3, 9],
      2: [3],
      3: [],
      4: [],
    });
    const read = await blockerCalls(root);
    expect(read).toHaveLength(1);
    expect(read[0]).not.toContain('states:');
    expect(read[0]).toContain('first: 100');
  });

  it('keeps the first 50 blockers the git host gives', async () => {
    const numbers = Array.from({ length: 60 }, (_, index) => 100 + index);
    await addProject(
      ctx.db(),
      ctx.work(),
      'app',
      githubData([ghIssue(1, T1)], [], {
        repositoryId: REPOSITORY_ID,
        blockedBy: { '1': numbers.map((number) => ghBlocker(number)) },
      }),
    );
    await collectNow();
    expect((await storedBlockers())[1]).toEqual(numbers.slice(0, 50));
  });

  it('reads the blockers of every open issue and of the updated issues at each later run', async () => {
    const data: FakeGitHostData = githubData(
      [ghIssue(1, T1), closedIssue(2), closedIssue(3), ghIssue(4, T1)],
      [],
      {
        repositoryId: REPOSITORY_ID,
        blockedBy: {
          '1': [ghBlocker(2), ghBlocker(4)],
          '2': [ghBlocker(4)],
          '3': [ghBlocker(4)],
        },
      },
    );
    const root = await addProject(ctx.db(), ctx.work(), 'app', data);
    await collectNow();
    await writeFakeGitHostData(root, {
      ...data,
      issues: [
        ghIssue(1, T1),
        closedIssue(2),
        closedIssue(3, T2),
        ghIssue(4, T1),
      ],
      blockedBy: { '1': [ghBlocker(4)], '2': [], '3': [ghBlocker(1)] },
      log: join(root, 'calls.log'),
    });
    await collectNow('2026-03-06T10:00:00Z');
    expect(await storedBlockers()).toEqual({
      1: [4],
      2: [4],
      3: [1],
      4: [],
    });
    const later = (await blockerCalls(root)).slice(1);
    expect(later).toHaveLength(2);
    expect(later[0]).toContain('states: [OPEN]');
    expect(later[0]).not.toContain('since=');
    expect(later[1]).toContain('states: [CLOSED]');
    expect(later[1]).toContain('since=2026-03-05T10:00:00+00:00');
  });

  it('reads only the open issues when no closed issue was updated', async () => {
    const data = githubData([ghIssue(1, T1), closedIssue(2)], [], {
      repositoryId: REPOSITORY_ID,
      blockedBy: { '1': [ghBlocker(2)] },
    });
    const root = await addProject(ctx.db(), ctx.work(), 'app', data);
    await collectNow();
    await collectNow('2026-03-06T10:00:00Z');
    const later = (await blockerCalls(root)).slice(1);
    expect(later).toHaveLength(1);
    expect(later[0]).toContain('states: [OPEN]');
  });

  it('gives every issue no blocker on a GitHub server without the field', async () => {
    const root = await addProject(
      ctx.db(),
      ctx.work(),
      'app',
      githubData([ghIssue(1, T1), closedIssue(2)], [], {
        noBlockerField: true,
        blockedBy: { '1': [ghBlocker(2)] },
      }),
    );
    await collectNow();
    expect(await storedBlockers()).toEqual({ 1: [], 2: [] });
    const [state] = await ctx
      .db()
      .select({ error: gitHostProject.error })
      .from(gitHostProject);
    expect(state?.error).toBeNull();
    expect(await blockerCalls(root)).toHaveLength(1);
  });

  it('reads a project collected before the blockers once again in full', async () => {
    const root = await addProject(
      ctx.db(),
      ctx.work(),
      'app',
      githubData([ghIssue(1, T1)], [], {
        repositoryId: REPOSITORY_ID,
        blockedBy: { '1': [ghBlocker(2)] },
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
        milestonesRead: true,
        assigneesRead: true,
      });
    await ctx
      .db()
      .insert(gitHostIssue)
      .values({
        remote,
        ref: '1',
        number: 1,
        title: 'Issue 1',
        state: 'open',
        labels: [],
        url: 'https://github.com/example-org/example-app/issues/1',
        createdAt: new Date(T0),
        updatedAt: new Date(T0),
      });
    expect(await storedBlockers()).toEqual({ 1: [] });
    await collectNow();
    const [first] = await calls(root);
    expect(first?.args.join(' ')).not.toContain('updated:');
    const [state] = await ctx
      .db()
      .select({ read: gitHostProject.blockersRead })
      .from(gitHostProject);
    expect(state?.read).toBe(true);
    expect(await storedBlockers()).toEqual({ 1: [2] });
  });
});
