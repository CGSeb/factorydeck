import { eq } from 'drizzle-orm';
import { describe, expect, it } from 'vitest';
import {
  gitHostIssue,
  gitHostProject,
  gitHostRequest,
  job,
} from '../db/schema.ts';
import { START } from '../test/auth-app.ts';
import { SHOP, at } from '../test/jobs.ts';
import { runnerRunsTest } from '../test/runner-runs.ts';

const t = runnerRunsTest();

const LABELS = {
  ready: 'ready',
  working: 'working',
  needs_spec: 'needs-spec',
  review: 'review',
  blocked: 'blocked',
};

async function collected(): Promise<void> {
  await t.h.db
    .update(gitHostProject)
    .set({ syncedFrom: START, stageLabels: LABELS })
    .where(eq(gitHostProject.remote, SHOP));
}

async function issue(
  reference: number | string,
  {
    blockedBy = [],
    state = 'open',
    labels = ['ready'],
  }: {
    blockedBy?: (number | string)[];
    state?: string;
    labels?: string[];
  } = {},
): Promise<void> {
  const ref = String(reference);
  await t.h.db.insert(gitHostIssue).values({
    remote: SHOP,
    ref,
    number: typeof reference === 'number' ? reference : null,
    title: `Issue ${ref}`,
    state,
    labels: labels.map((name) => ({ name, color: null })),
    url: `https://${SHOP}/issues/${ref}`,
    createdAt: START,
    updatedAt: START,
    blockedBy: blockedBy.map(String),
  });
}

async function setIssue(
  number: number,
  values: Partial<typeof gitHostIssue.$inferInsert>,
): Promise<void> {
  await t.h.db
    .update(gitHostIssue)
    .set(values)
    .where(eq(gitHostIssue.number, number));
}

async function mergedRequest(number: number, closes: number[]): Promise<void> {
  await t.h.db.insert(gitHostRequest).values({
    remote: SHOP,
    number,
    title: `Request ${String(number)}`,
    state: 'merged',
    draft: false,
    headBranch: `feat/${String(number)}`,
    url: `https://${SHOP}/pull/${String(number)}`,
    createdAt: START,
    mergedAt: START,
    updatedAt: START,
    closes: closes.map(String),
    checks: 'passing',
  });
}

async function claimed(token: string, instance: string): Promise<unknown> {
  const answer = await t.claim(token, { instance });
  if (answer.status === 204) return undefined;
  const body = answer.body as { run: { issue: number; kind: string } };
  return { issue: body.run.issue, kind: body.run.kind };
}

async function waitingOn(id: number): Promise<unknown> {
  const answer = await t.send('GET', `/api/jobs/${String(id)}`);
  return (answer.body as { job: { waitingOn: unknown } }).job.waitingOn;
}

async function listedWaitingOn(): Promise<Record<number, unknown>> {
  const answer = await t.send('GET', '/api/jobs');
  const { jobs } = answer.body as {
    jobs: { id: number; waitingOn: unknown }[];
  };
  return Object.fromEntries(jobs.map((job) => [job.id, job.waitingOn]));
}

describe('a claim and the issues a job waits on', () => {
  it('skips a held build and a held fix until their blockers are merged or closed', async () => {
    const { token, instance } = await t.runner('laptop', { slots: 4 });
    await collected();
    await issue(1);
    await issue(2);
    await issue(3, { blockedBy: [1] });
    await issue(4, { blockedBy: [2] });
    await t.addJob({ issueNumber: 3, queuedAt: at(1_000) });
    await t.addJob({ issueNumber: 4, kind: 'fix', queuedAt: at(2_000) });
    expect(await claimed(token, instance)).toBeUndefined();
    await setIssue(2, { state: 'closed' });
    expect(await claimed(token, instance)).toEqual({ issue: 4, kind: 'fix' });
    await mergedRequest(10, [1]);
    await setIssue(1, { state: 'closed' });
    expect(await claimed(token, instance)).toEqual({ issue: 3, kind: 'build' });
  });

  it('holds a job on an open or uncollected key-reference blocker, not on a done one', async () => {
    const { token, instance } = await t.runner('laptop', { slots: 4 });
    await collected();
    await issue('ENG-1', { labels: ['working'] });
    await issue('ENG-2', { state: 'closed', labels: [] });
    await issue(3, { blockedBy: ['ENG-1'] });
    await issue(4, { blockedBy: ['ENG-99'] });
    await issue(5, { blockedBy: ['ENG-2'] });
    await t.addJob({ issueNumber: 3, queuedAt: at(1_000) });
    await t.addJob({ issueNumber: 4, queuedAt: at(2_000) });
    await t.addJob({ issueNumber: 5, queuedAt: at(3_000) });
    expect(await claimed(token, instance)).toEqual({ issue: 5, kind: 'build' });
    expect(await claimed(token, instance)).toBeUndefined();
    await t.h.db
      .update(gitHostIssue)
      .set({ state: 'closed' })
      .where(eq(gitHostIssue.ref, 'ENG-1'));
    expect(await claimed(token, instance)).toEqual({ issue: 3, kind: 'build' });
    expect(await claimed(token, instance)).toBeUndefined();
  });

  it('holds a key-reference job on an open key blocker until it is done', async () => {
    const { token, instance } = await t.runner('laptop', { slots: 4 });
    await collected();
    await issue('ENG-1', { labels: ['working'] });
    await issue('ENG-2', { blockedBy: ['ENG-1'] });
    const held = await t.h.db
      .insert(job)
      .values({
        projectId: t.shopId,
        issueRef: 'ENG-2',
        agent: 'claude-code',
        state: 'queued',
        createdAt: START,
        queuedAt: at(1_000),
      })
      .returning({ id: job.id });
    const id = held[0]?.id ?? 0;
    expect(await claimed(token, instance)).toBeUndefined();
    const listed = await t.send('GET', `/api/jobs/${String(id)}`);
    expect(listed.body).toMatchObject({
      job: { waitingOn: [], waitingOnReferences: ['ENG-1'] },
    });
    await t.h.db
      .update(gitHostIssue)
      .set({ state: 'closed' })
      .where(eq(gitHostIssue.ref, 'ENG-1'));
    expect(await claimed(token, instance)).toEqual({
      issue: undefined,
      kind: 'build',
    });
  });

  it('keeps a job held on an unknown blocker', async () => {
    const { token, instance } = await t.runner('laptop');
    await collected();
    await issue(3, { blockedBy: [99] });
    await t.addJob({ issueNumber: 3 });
    expect(await claimed(token, instance)).toBeUndefined();
  });

  it('does not hold back a younger job of the same project', async () => {
    const { token, instance } = await t.runner('laptop', { slots: 4 });
    await collected();
    await issue(1);
    await issue(2, { blockedBy: [1] });
    await issue(5);
    await t.addJob({ issueNumber: 2, queuedAt: at(1_000) });
    await t.addJob({ issueNumber: 5, queuedAt: at(2_000) });
    expect(await claimed(token, instance)).toEqual({ issue: 5, kind: 'build' });
    expect(await claimed(token, instance)).toBeUndefined();
  });

  it('holds a job queued before its blocker link was collected', async () => {
    const { token, instance } = await t.runner('laptop', { slots: 4 });
    await collected();
    await issue(1);
    await issue(2);
    await t.addJob({ issueNumber: 2 });
    await setIssue(2, { blockedBy: ['1'] });
    expect(await claimed(token, instance)).toBeUndefined();
  });

  it('claims a held job once its issue is closed or merged', async () => {
    const { token, instance } = await t.runner('laptop', { slots: 4 });
    await collected();
    await issue(1);
    await issue(2, { blockedBy: [1] });
    await t.addJob({ issueNumber: 2 });
    await setIssue(2, { state: 'closed' });
    expect(await claimed(token, instance)).toEqual({ issue: 2, kind: 'build' });
  });

  it('never holds an answer or a changes job of a waiting issue', async () => {
    const { token, instance } = await t.runner('laptop', { slots: 4 });
    await collected();
    await issue(1);
    await issue(2, { blockedBy: [1] });
    await issue(3, { blockedBy: [1] });
    await t.addJob({
      issueNumber: 2,
      kind: 'answer',
      commentUrl: `https://${SHOP}/issues/2#issuecomment-1`,
      queuedAt: at(1_000),
    });
    await t.addJob({
      issueNumber: 3,
      kind: 'changes',
      commentUrl: `https://${SHOP}/pull/12#issuecomment-2`,
      pullRequest: 12,
      queuedAt: at(2_000),
    });
    expect(await claimed(token, instance)).toEqual({
      issue: 2,
      kind: 'answer',
    });
    expect(await claimed(token, instance)).toEqual({
      issue: 3,
      kind: 'changes',
    });
  });
});

describe('waitingOn of a job', () => {
  it('lists the open and unknown blockers of a held queued job, sorted', async () => {
    await collected();
    await issue(1);
    await issue(5);
    await issue(6, { state: 'closed' });
    await issue(7, { blockedBy: [99, 5, 6, 1] });
    const queued = await t.addJob({ issueNumber: 7 });
    expect(await waitingOn(queued)).toEqual([1, 5, 99]);
    expect((await listedWaitingOn())[queued]).toEqual([1, 5, 99]);
  });

  it('is empty for a running and an ended job, and for a job of an issue no longer waiting', async () => {
    await collected();
    await issue(1);
    await issue(2, { blockedBy: [1] });
    await issue(3, { blockedBy: [1] });
    await issue(4, { blockedBy: [1] });
    await issue(5, { blockedBy: [1] });
    const running = await t.addJob({ issueNumber: 2, state: 'running' });
    await t.addRun(running, { attempt: 1 });
    const ended = await t.addJob({
      issueNumber: 3,
      state: 'cancelled',
      finishedAt: at(1_000),
    });
    const answer = await t.addJob({
      issueNumber: 4,
      kind: 'answer',
      commentUrl: `https://${SHOP}/issues/4#issuecomment-1`,
    });
    const released = await t.addJob({ issueNumber: 5 });
    expect(await waitingOn(running)).toEqual([]);
    expect(await waitingOn(ended)).toEqual([]);
    expect(await waitingOn(answer)).toEqual([]);
    expect(await waitingOn(released)).toEqual([1]);
    await setIssue(1, { state: 'closed' });
    expect(await waitingOn(released)).toEqual([]);
  });
});
