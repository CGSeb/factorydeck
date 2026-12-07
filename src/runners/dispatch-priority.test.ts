import { sql } from 'drizzle-orm';
import { describe, expect, it } from 'vitest';
import { job } from '../db/schema.ts';
import { BUG, READY, dispatchTest, minutes } from '../test/dispatch.ts';
import { dispatchProject } from './dispatch.ts';

const t = dispatchTest({ fresh: true });

async function queuedById(): Promise<number[]> {
  return (await t.jobs())
    .filter((row) => row.auto && row.state === 'queued')
    .map((row) => Number(row.issueRef));
}

async function threeBugs(): Promise<void> {
  await t.issue(1, { title: 'Alpha', labels: [READY, BUG] });
  await t.issue(2, { title: 'Beta', labels: [READY, BUG, 'P2'] });
  await t.issue(3, { title: 'Gamma', labels: [READY, BUG, 'p0'] });
}

async function end(number: number, at: Date): Promise<void> {
  await t.db
    .update(job)
    .set({ state: 'succeeded', finishedAt: at })
    .where(sql`${job.issueRef} = ${String(number)}`);
}

describe('priority labels in the automatic dispatch', () => {
  it('queues the highest priority first, one job after the other', async () => {
    await t.setProject({ priorityLabels: ['P0', 'P1', 'P2'] });
    await threeBugs();
    await dispatchProject(t.db, t.projectId, minutes(100));
    expect(await queuedById()).toEqual([3, 2, 1]);
  });

  it('takes one at a time with Jobs at once 1, Gamma then Beta then Alpha', async () => {
    await t.setProject({ priorityLabels: ['P0', 'P1', 'P2'], maxRunning: 1 });
    await threeBugs();
    await dispatchProject(t.db, t.projectId, minutes(100));
    expect(await queuedById()).toEqual([3]);
    await end(3, minutes(101));
    await dispatchProject(t.db, t.projectId, minutes(102));
    expect(await queuedById()).toEqual([2]);
    await end(2, minutes(103));
    await dispatchProject(t.db, t.projectId, minutes(104));
    expect(await queuedById()).toEqual([1]);
  });

  it('keeps the order by title with no priority labels', async () => {
    await threeBugs();
    await dispatchProject(t.db, t.projectId, minutes(100));
    expect(await queuedById()).toEqual([1, 2, 3]);
  });

  it('leaves queued jobs in place, and queues a new P0 before lower ones once there is room', async () => {
    await t.setProject({ priorityLabels: ['P0', 'P1', 'P2'], maxRunning: 1 });
    await t.issue(1, { title: 'Alpha', labels: [READY, BUG] });
    await t.issue(2, { title: 'Beta', labels: [READY, BUG, 'P2'] });
    await dispatchProject(t.db, t.projectId, minutes(100));
    expect(await queuedById()).toEqual([2]);
    await t.issue(3, { title: 'Gamma', labels: [READY, BUG, 'P0'] });
    await dispatchProject(t.db, t.projectId, minutes(101));
    expect(await queuedById()).toEqual([2]);
    await end(2, minutes(102));
    await dispatchProject(t.db, t.projectId, minutes(103));
    expect(await queuedById()).toEqual([3]);
  });
});
