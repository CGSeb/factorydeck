import { describe, expect, it } from 'vitest';
import type { FakeGitHostData } from '../demo/fake-git-host.ts';
import { blockerHelpers } from '../test/blockers.ts';
import { T0, T1, addProject } from '../test/git-host.ts';
import { outcomeContext } from '../test/outcome.ts';

const ctx = outcomeContext();
const { collectNow, storedBlockers, blockerCalls } = blockerHelpers(ctx);

function glIssue(iid: number, state = 'opened') {
  return {
    iid,
    title: `Issue ${String(iid)}`,
    state,
    labels: [],
    web_url: `https://gitlab.com/example-group/example-api/-/issues/${String(iid)}`,
    created_at: T0,
    closed_at: state === 'closed' ? T1 : null,
    updated_at: T1,
  };
}

function gitlabData(extra: Partial<FakeGitHostData>): FakeGitHostData {
  return {
    host: 'gitlab',
    repository: 'example-group/example-api',
    issues: [glIssue(7), glIssue(8, 'closed'), glIssue(9)],
    requests: [],
    repositoryId: 'gid://gitlab/Project/12',
    ...extra,
  };
}

describe('collecting the blockers of GitLab issues', () => {
  it('stores the blockers of the same project, open and closed', async () => {
    const root = await addProject(
      ctx.db(),
      ctx.work(),
      'api',
      gitlabData({
        blockedBy: {
          '7': [
            { iid: '9', projectId: 12 },
            { iid: '8', projectId: 12 },
            { iid: '3', projectId: 13 },
            { iid: '7', projectId: 12 },
          ],
          '8': [{ iid: '9', projectId: 12 }],
        },
      }),
    );
    await collectNow();
    expect(await storedBlockers()).toEqual({ 7: [8, 9], 8: [9], 9: [] });
    const read = await blockerCalls(root);
    expect(read).toHaveLength(1);
    expect(read[0]).toContain('state: all');
    expect(read[0]).toContain('path=example-group/example-api');
  });

  it('gives every issue no blocker on a project without blocking links', async () => {
    await addProject(
      ctx.db(),
      ctx.work(),
      'api',
      gitlabData({ blockedBy: { '7': null, '8': [] } }),
    );
    await collectNow();
    expect(await storedBlockers()).toEqual({ 7: [], 8: [], 9: [] });
  });

  it('gives every issue no blocker on a GitLab server without the field', async () => {
    await addProject(
      ctx.db(),
      ctx.work(),
      'api',
      gitlabData({
        noBlockerField: true,
        blockedBy: { '7': [{ iid: '9', projectId: 12 }] },
      }),
    );
    await collectNow();
    expect(await storedBlockers()).toEqual({ 7: [], 8: [], 9: [] });
  });
});
