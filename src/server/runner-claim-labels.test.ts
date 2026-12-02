import { eq } from 'drizzle-orm';
import { describe, expect, it } from 'vitest';
import { gitHostIssue, gitHostProject } from '../db/schema.ts';
import { SHOP, at } from '../test/jobs.ts';
import { runnerRunsTest } from '../test/runner-runs.ts';

const t = runnerRunsTest();
const COMMENT = 'https://github.com/owner/shop/pull/12#issuecomment-1';

function claimedIssue(answer: { body: unknown }): number | undefined {
  return (answer.body as { run?: { issue: number } } | null)?.run?.issue;
}

describe('the runner labels of a claim', () => {
  it('takes a job whose labels the runner holds, or a job with none', async () => {
    const { token, instance } = await t.runner('laptop', {
      labels: ['gpu', 'linux', 'x'],
      slots: 4,
    });
    await t.addJob({ issueNumber: 1, runsOn: ['gpu', 'linux'] });
    await t.addJob({ issueNumber: 2, queuedAt: at(1_000) });
    await t.addJob({ issueNumber: 3, queuedAt: at(2_000), runsOn: ['linux'] });
    const issues = [];
    for (let claim = 0; claim < 3; claim += 1) {
      issues.push(claimedIssue(await t.claim(token, { instance })));
    }
    expect(issues).toEqual([1, 2, 3]);
  });

  it('skips a job with a label the runner lacks, without holding a younger one back', async () => {
    const { token, instance } = await t.runner('laptop', {
      labels: ['linux'],
    });
    await t.addJob({ issueNumber: 1, runsOn: ['gpu', 'linux'] });
    await t.addJob({ issueNumber: 2, queuedAt: at(1_000), runsOn: ['GPU'] });
    await t.addJob({ issueNumber: 3, queuedAt: at(2_000), runsOn: ['linux'] });
    expect(claimedIssue(await t.claim(token, { instance }))).toBe(3);
    expect((await t.claim(token, { instance })).status).toBe(204);
    const gpu = await t.runner('gpu-box', { labels: ['gpu', 'linux'] });
    expect(
      claimedIssue(await t.claim(gpu.token, { instance: gpu.instance })),
    ).toBe(1);
  });
});

describe('the kind fields of a claim', () => {
  it('answers the kind, the comment, the pull request and the issue kind', async () => {
    const { token, instance } = await t.runner('laptop', { slots: 4 });
    await t.h.db
      .update(gitHostProject)
      .set({ bugLabel: 'bug' })
      .where(eq(gitHostProject.remote, SHOP));
    await t.issue(SHOP, 1, { labels: ['Bug'] });
    await t.issue(SHOP, 2, { labels: ['spec'] });
    await t.addJob({
      issueNumber: 1,
      kind: 'changes',
      commentUrl: COMMENT,
      pullRequest: 12,
    });
    await t.addJob({ issueNumber: 2, queuedAt: at(1_000) });
    await t.addJob({ issueNumber: 3, queuedAt: at(2_000), kind: 'fix' });
    const runs = [];
    for (let claim = 0; claim < 3; claim += 1) {
      runs.push((await t.claim(token, { instance })).body);
    }
    expect(runs).toMatchObject([
      {
        run: {
          issue: 1,
          kind: 'changes',
          commentUrl: COMMENT,
          pullRequest: 12,
          issueKind: 'bug',
        },
      },
      {
        run: {
          issue: 2,
          kind: 'build',
          commentUrl: null,
          pullRequest: null,
          issueKind: 'feature',
        },
      },
      { run: { issue: 3, kind: 'fix', issueKind: null } },
    ]);
  });

  it('reads the issue kind from the labels at claim time', async () => {
    const { token, instance } = await t.runner('laptop');
    await t.h.db
      .update(gitHostProject)
      .set({ bugLabel: 'bug' })
      .where(eq(gitHostProject.remote, SHOP));
    await t.issue(SHOP, 4);
    await t.addJob({ issueNumber: 4 });
    await t.h.db
      .update(gitHostIssue)
      .set({ labels: [{ name: 'bug', color: null }] });
    expect((await t.claim(token, { instance })).body).toMatchObject({
      run: { kind: 'build', issueKind: 'bug' },
    });
  });
});
