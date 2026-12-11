import { eq } from 'drizzle-orm';
import { describe, expect, it } from 'vitest';
import { job } from '../db/schema.ts';
import { at, jobsTest } from '../test/jobs.ts';

const t = jobsTest();

async function listed(query = ''): Promise<{ counts: unknown }> {
  const answer = await t.send('GET', `/api/jobs${query}`);
  expect(answer.status).toBe(200);
  return answer.body as { counts: unknown };
}

describe('GET /api/jobs ended counts', () => {
  const ENDED_KEYS = [
    'all',
    'queued',
    'running',
    'ended',
    'succeeded',
    'failed',
    'cancelled',
  ];

  async function mixed(): Promise<void> {
    await t.addJob({ issueNumber: 1, state: 'succeeded', finishedAt: at(10) });
    await t.addJob({ issueNumber: 2, state: 'succeeded', finishedAt: at(20) });
    await t.addJob({ issueNumber: 3, state: 'failed', finishedAt: at(30) });
    await t.addJob({
      issueNumber: 4,
      state: 'cancelled',
      finishedAt: at(40),
      cancelReason: "The project's remote changed",
    });
    await t.addJob({ issueNumber: 5, state: 'queued' });
    await t.addJob({
      projectId: t.storeId,
      issueNumber: 1,
      state: 'failed',
      failure: 'Runner old-box stopped responding',
      finishedAt: at(50),
    });
    await t.addJob({
      projectId: t.storeId,
      issueNumber: 2,
      state: 'cancelled',
      finishedAt: at(60),
    });
  }

  it('splits the ended jobs by state, in a fixed key order, with and without project', async () => {
    await mixed();
    const all = await listed();
    expect(Object.keys(all.counts as object)).toEqual(ENDED_KEYS);
    expect(all.counts).toEqual({
      all: 7,
      queued: 1,
      running: 0,
      ended: 6,
      succeeded: 2,
      failed: 2,
      cancelled: 2,
    });
    expect((await listed('?project=shop')).counts).toEqual({
      all: 5,
      queued: 1,
      running: 0,
      ended: 4,
      succeeded: 2,
      failed: 1,
      cancelled: 1,
    });
    expect((await listed('?project=store')).counts).toEqual({
      all: 2,
      queued: 0,
      running: 0,
      ended: 2,
      succeeded: 0,
      failed: 1,
      cancelled: 1,
    });
    expect((await listed('?project=')).counts).toEqual(all.counts);
  });

  it('counts nothing for an unknown project or without jobs', async () => {
    const none = {
      all: 0,
      queued: 0,
      running: 0,
      ended: 0,
      succeeded: 0,
      failed: 0,
      cancelled: 0,
    };
    expect((await listed()).counts).toEqual(none);
    await mixed();
    expect((await listed('?project=nothing')).counts).toEqual(none);
  });

  it('ignores the state filter', async () => {
    await mixed();
    const all = (await listed()).counts;
    for (const state of ['queued', 'running', 'ended']) {
      expect((await listed(`?state=${state}`)).counts).toEqual(all);
    }
  });

  it('leaves the ended counts when a job is run again', async () => {
    await mixed();
    const again = await t.addJob({
      issueNumber: 6,
      state: 'queued',
      queuedAt: at(70),
    });
    await t.addRun(again, {
      attempt: 1,
      startedAt: at(71),
      endedAt: at(72),
      outcome: 'failed',
    });
    expect((await listed()).counts).toMatchObject({
      queued: 2,
      ended: 6,
      failed: 2,
    });
  });

  it('counts a running job with a cancel requested as running until it is cancelled', async () => {
    const id = await t.addJob({
      issueNumber: 1,
      state: 'running',
      cancelRequestedAt: at(5),
      cancelRequestedBy: t.bob.id,
    });
    expect((await listed()).counts).toEqual({
      all: 1,
      queued: 0,
      running: 1,
      ended: 0,
      succeeded: 0,
      failed: 0,
      cancelled: 0,
    });
    await t.h.db
      .update(job)
      .set({ state: 'cancelled', finishedAt: at(9) })
      .where(eq(job.id, id));
    expect((await listed()).counts).toEqual({
      all: 1,
      queued: 0,
      running: 0,
      ended: 1,
      succeeded: 0,
      failed: 0,
      cancelled: 1,
    });
  });
});
