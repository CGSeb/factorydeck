import { describe, expect, it } from 'vitest';
import { job } from '../db/schema.ts';
import { START } from '../test/auth-app.ts';
import { at, jobsTest } from '../test/jobs.ts';

const t = jobsTest();

interface Listed {
  jobs: { id: number; state: string; issue: { number: number } }[];
  counts: unknown;
}

async function listed(query = ''): Promise<Listed> {
  const answer = await t.send('GET', `/api/jobs${query}`);
  expect(answer.status).toBe(200);
  return answer.body as Listed;
}

describe('GET /api/jobs order and cap', () => {
  it('caps the ended jobs at the 200 that ended last', async () => {
    await t.h.db.insert(job).values(
      Array.from({ length: 205 }, (_, index) => ({
        projectId: t.shopId,
        issueRef: String(index + 1),
        agent: 'codex',
        state: 'succeeded',
        createdAt: START,
        queuedAt: at(index * 1000),
        finishedAt: at(1_000_000 - index * 1000),
      })),
    );
    await t.addJob({ issueNumber: 900, queuedAt: at(5) });
    const all = await listed();
    expect(all.jobs).toHaveLength(201);
    expect(all.jobs[0]?.state).toBe('queued');
    const ended = await listed('?state=ended');
    expect(ended.jobs).toHaveLength(200);
    expect(ended.counts).toMatchObject({
      ended: 205,
      succeeded: 205,
      failed: 0,
      cancelled: 0,
    });
    const numbers = ended.jobs.map(({ issue }) => issue.number);
    expect(numbers.slice(0, 2)).toEqual([1, 2]);
    expect(numbers.at(-1)).toBe(200);
  });

  it('orders each group and breaks ties by the highest id', async () => {
    const runOld = await t.addJob({ issueNumber: 1, state: 'running' });
    await t.addRun(runOld, { attempt: 1, startedAt: at(100) });
    const runNew = await t.addJob({ issueNumber: 2, state: 'running' });
    await t.addRun(runNew, { attempt: 1, startedAt: at(300) });
    const runTie = await t.addJob({ issueNumber: 3, state: 'running' });
    await t.addRun(runTie, { attempt: 1, startedAt: at(100) });
    const runAgain = await t.addJob({ issueNumber: 4, state: 'running' });
    await t.addRun(runAgain, { attempt: 1, startedAt: at(900) });
    await t.addRun(runAgain, { attempt: 2, startedAt: at(200) });
    const queuedLate = await t.addJob({ issueNumber: 5, queuedAt: at(50) });
    const queuedEarly = await t.addJob({ issueNumber: 6, queuedAt: at(10) });
    const queuedTie = await t.addJob({ issueNumber: 7, queuedAt: at(10) });
    const endedEarly = await t.addJob({
      issueNumber: 8,
      state: 'failed',
      queuedAt: at(900),
      finishedAt: at(1000),
    });
    const endedLate = await t.addJob({
      issueNumber: 9,
      state: 'cancelled',
      queuedAt: at(1),
      finishedAt: at(2000),
    });
    const endedTie = await t.addJob({
      issueNumber: 10,
      state: 'succeeded',
      queuedAt: at(5),
      finishedAt: at(1000),
    });
    expect((await listed()).jobs.map((row) => row.id)).toEqual([
      runNew,
      runAgain,
      runTie,
      runOld,
      queuedTie,
      queuedEarly,
      queuedLate,
      endedLate,
      endedTie,
      endedEarly,
    ]);
    expect((await listed('?state=running')).jobs.map((row) => row.id)).toEqual([
      runNew,
      runAgain,
      runTie,
      runOld,
    ]);
  });
});
