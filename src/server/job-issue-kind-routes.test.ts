import { and, eq } from 'drizzle-orm';
import { describe, expect, it } from 'vitest';
import { gitHostIssue, gitHostProject } from '../db/schema.ts';
import { SHOP, STORE, jobsTest } from '../test/jobs.ts';

const t = jobsTest();

async function withBugLabel(remote: string, label: string): Promise<void> {
  await t.h.db
    .update(gitHostProject)
    .set({ bugLabel: label })
    .where(eq(gitHostProject.remote, remote));
}

async function relabel(
  remote: string,
  number: number,
  labels: string[],
): Promise<void> {
  await t.h.db
    .update(gitHostIssue)
    .set({ labels: labels.map((name) => ({ name, color: null })) })
    .where(
      and(eq(gitHostIssue.remote, remote), eq(gitHostIssue.number, number)),
    );
}

async function issueKindOf(id: number): Promise<unknown> {
  const answer = await t.send('GET', `/api/jobs/${String(id)}`);
  expect(answer.status).toBe(200);
  return (answer.body as { job: { issueKind: unknown } }).job.issueKind;
}

async function listed(): Promise<Map<number, unknown>> {
  const answer = await t.send('GET', '/api/jobs');
  expect(answer.status).toBe(200);
  const { jobs } = answer.body as {
    jobs: { id: number; issueKind: unknown }[];
  };
  return new Map(jobs.map((item) => [item.id, item.issueKind]));
}

describe('issueKind on the jobs routes', () => {
  it('reads bug, feature, or null for an issue not collected', async () => {
    await withBugLabel(SHOP, 'bug');
    await t.issue(SHOP, 1, { labels: ['spec'] });
    await t.issue(SHOP, 2, { labels: ['spec', ' Bug '] });
    const feature = await t.addJob({ issueNumber: 1 });
    const bug = await t.addJob({ issueNumber: 2, kind: 'fix' });
    const missing = await t.addJob({ issueNumber: 3 });
    expect(await issueKindOf(feature)).toBe('feature');
    expect(await issueKindOf(bug)).toBe('bug');
    expect(await issueKindOf(missing)).toBeNull();
    const page = await t.send('GET', `/api/jobs/${String(bug)}`);
    expect(page.body).toMatchObject({
      job: { issue: { number: 2, reference: '2', title: 'Issue 2' } },
    });
    const all = await listed();
    expect(all.get(feature)).toBe('feature');
    expect(all.get(bug)).toBe('bug');
    expect(all.get(missing)).toBeNull();
  });

  it('reads a feature in a project with no bug label', async () => {
    await t.issue(STORE, 4, { labels: ['bug'] });
    const id = await t.addJob({ projectId: t.storeId, issueNumber: 4 });
    expect(await issueKindOf(id)).toBe('feature');
  });

  it('follows the current labels at each request, never the job kind', async () => {
    await withBugLabel(SHOP, 'bug');
    await t.issue(SHOP, 5, { labels: ['spec'] });
    const id = await t.addJob({ issueNumber: 5, kind: 'build' });
    expect(await issueKindOf(id)).toBe('feature');
    await relabel(SHOP, 5, ['bug']);
    expect(await issueKindOf(id)).toBe('bug');
    expect((await listed()).get(id)).toBe('bug');
    const answer = await t.send('GET', `/api/jobs/${String(id)}`);
    expect((answer.body as { job: { kind: string } }).job.kind).toBe('build');
  });

  it('follows a change of the project bug label', async () => {
    await withBugLabel(SHOP, 'bug');
    await t.issue(SHOP, 6, { labels: ['defect'] });
    const id = await t.addJob({ issueNumber: 6 });
    expect(await issueKindOf(id)).toBe('feature');
    await withBugLabel(SHOP, 'defect');
    expect(await issueKindOf(id)).toBe('bug');
  });
});
