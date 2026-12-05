import { eq } from 'drizzle-orm';
import { describe, expect, it } from 'vitest';
import { jobRun, runner } from '../db/schema.ts';
import { answer } from '../test/runner-heartbeat.ts';
import { NOT_RESPONDING_MS, runnerListTest } from '../test/runner-list.ts';

const r = runnerListTest();
const { t } = r;

describe('a removal at the same time as the runner', () => {
  function pause(ms: number): Promise<void> {
    // real-time-ok: each caller asserts that nothing happens over a real interval, and no event marks an absence
    return new Promise((resolve) => setTimeout(resolve, ms));
  }

  it('loses to a heartbeat that holds the row: the runner is online', async () => {
    const { id } = await r.startRunner('laptop');
    t.later(NOT_RESPONDING_MS);
    let removal: Promise<Response> | undefined;
    await t.h.db.transaction(async (tx) => {
      await tx
        .update(runner)
        .set({ lastSeenAt: t.h.clock })
        .where(eq(runner.id, id));
      removal = r.remove(id);
      await pause(300);
    });
    expect(await answer(await (removal ?? r.remove(id)))).toEqual({
      status: 409,
      body: { error: 'laptop is online' },
    });
  });

  it('loses to a run being claimed: the run keeps its runner', async () => {
    const { id } = await r.startRunner('laptop');
    t.later(NOT_RESPONDING_MS);
    const jobId = await r.addJob(3);
    let removal: Promise<Response> | undefined;
    await t.h.db.transaction(async (tx) => {
      await tx.insert(jobRun).values({
        jobId,
        attempt: 1,
        runnerId: id,
        runnerName: 'laptop',
        startedAt: t.h.clock,
        leaseExpiresAt: t.h.clock,
      });
      removal = r.remove(id);
      await pause(300);
    });
    expect(await answer(await (removal ?? r.remove(id)))).toEqual({
      status: 409,
      body: { error: 'laptop still holds a job' },
    });
    expect(
      await t.h.db.select({ runnerId: jobRun.runnerId }).from(jobRun),
    ).toEqual([{ runnerId: id }]);
  });
});
