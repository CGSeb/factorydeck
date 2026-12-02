import { describe, expect, it } from 'vitest';
import { at } from '../test/jobs.ts';
import { jobState, runnerRunsTest } from '../test/runner-runs.ts';
import { leaseSweep } from './lease.ts';

const t = runnerRunsTest();
const MINUTES = 60_000;

async function claimedRun(
  token: string,
  instance: string,
  issueNumber: number,
): Promise<{ id: number; run: number }> {
  const id = await t.addJob({ issueNumber });
  const answer = await t.claim(token, { instance });
  return { id, run: (answer.body as { run: { id: number } }).run.id };
}

function sweeper(answers: { up: boolean } = { up: true }) {
  return leaseSweep(
    t.h.db,
    () => Promise.resolve(answers.up),
    () => t.h.clock,
  );
}

describe('the lease sweep', () => {
  it('pushes the open leases at its first sweep, then ends the runs whose lease passed', async () => {
    const { token, instance } = await t.runner('laptop', { slots: 3 });
    const renewed = await claimedRun(token, instance, 1);
    const lost = await claimedRun(token, instance, 2);
    const cancelled = await claimedRun(token, instance, 3);
    await t.send('POST', `/api/jobs/${String(cancelled.id)}/cancel`);
    const sweep = sweeper();
    t.cli.later(30 * MINUTES);
    await sweep();
    for (const { run } of [renewed, lost, cancelled]) {
      expect(await t.run(run)).toMatchObject({
        endedAt: null,
        leaseExpiresAt: at(40 * MINUTES),
      });
    }
    t.cli.later(5 * MINUTES);
    await t.beat(token, { instance, start: false, runs: [renewed.run] });
    t.cli.later(5 * MINUTES + 1);
    await sweep();
    const ended = at(40 * MINUTES + 1);
    expect(await t.run(renewed.run)).toMatchObject({ endedAt: null });
    expect(await t.run(lost.run)).toMatchObject({
      endedAt: ended,
      outcome: 'lost',
    });
    expect(await jobState(t, lost.id)).toEqual({
      state: 'failed',
      failure: 'Runner laptop stopped responding',
      result: null,
      finishedAt: ended,
    });
    expect(await t.run(cancelled.run)).toMatchObject({ outcome: 'lost' });
    expect(await jobState(t, cancelled.id)).toMatchObject({
      state: 'cancelled',
      failure: 'Cancelled by Ada',
    });
    expect((await t.stored(renewed.id))?.state).toBe('running');
  });

  it('ends a run whose runner was deleted with the name it kept, and queues nothing again', async () => {
    const { token, instance } = await t.runner('laptop');
    const { id, run } = await claimedRun(token, instance, 1);
    await t.cli.post(
      '/api/cli/logout',
      {},
      { authorization: `Bearer ${token}` },
    );
    const sweep = sweeper();
    await sweep();
    t.cli.later(10 * MINUTES + 1);
    await sweep();
    expect(await t.run(run)).toMatchObject({ runnerId: null, outcome: 'lost' });
    expect(await jobState(t, id)).toMatchObject({
      state: 'failed',
      failure: 'Runner laptop stopped responding',
    });
    const other = await t.runner('other');
    expect(
      await t.claim(other.token, { instance: other.instance }),
    ).toMatchObject({ status: 204 });
  });

  it('skips the minutes the database does not answer, and pushes the leases when it answers again', async () => {
    const { token, instance } = await t.runner('laptop');
    const { run } = await claimedRun(token, instance, 1);
    const answers = { up: true };
    const sweep = sweeper(answers);
    await sweep();
    answers.up = false;
    t.cli.later(20 * MINUTES);
    await sweep();
    expect(await t.run(run)).toMatchObject({ endedAt: null });
    answers.up = true;
    await sweep();
    expect(await t.run(run)).toMatchObject({
      endedAt: null,
      leaseExpiresAt: at(30 * MINUTES),
    });
    t.cli.later(10 * MINUTES + 1);
    await sweep();
    expect(await t.run(run)).toMatchObject({ outcome: 'lost' });
  });
});
