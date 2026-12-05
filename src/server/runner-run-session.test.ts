import { eq } from 'drizzle-orm';
import { describe, expect, it } from 'vitest';
import { job } from '../db/schema.ts';
import { endExpiredRuns } from '../runners/lease.ts';
import { at } from '../test/jobs.ts';
import { runnerRunsTest } from '../test/runner-runs.ts';

const t = runnerRunsTest();

async function claimed(
  issueNumber: number,
  queuedAt = at(1_000),
): Promise<{ token: string; instance: string; run: number; id: number }> {
  const { token, instance } = await t.runner(`box-${String(issueNumber)}`);
  const id = await t.addJob({ issueNumber, queuedAt });
  const answer = await t.claim(token, { instance });
  t.cli.later(5_000);
  return {
    token,
    instance,
    id,
    run: (answer.body as { run: { id: number } }).run.id,
  };
}

const FAILED = { outcome: 'failed', exitCode: 1, failure: 'Tests failed' };

async function detail(id: number) {
  const answer = await t.send('GET', `/api/jobs/${String(id)}`);
  return (answer.body as { runs: Record<string, unknown>[] }).runs;
}

describe('the queue time, session and failure of a run', () => {
  it('stores the queue time of the job at the claim, and no session or failure', async () => {
    const { run } = await claimed(1, at(1_000));
    expect(await t.run(run)).toMatchObject({
      queuedAt: at(1_000),
      sessionId: null,
      failure: null,
    });
  });

  it('keeps the earlier runs of a job run again, each with its own queue time and failure', async () => {
    const { token, instance, id, run } = await claimed(1, at(1_000));
    await t.complete(token, run, { ...FAILED, sessionId: 'session-1' });
    await t.h.db
      .update(job)
      .set({
        state: 'queued',
        queuedAt: at(2_000),
        failure: null,
        finishedAt: null,
      })
      .where(eq(job.id, id));
    expect((await t.claim(token, { instance })).status).toBe(200);
    const runs = await detail(id);
    expect(runs).toMatchObject([
      {
        attempt: 1,
        queuedAt: at(1_000).toISOString(),
        sessionId: 'session-1',
        failure: 'Tests failed',
      },
      {
        attempt: 2,
        queuedAt: at(2_000).toISOString(),
        sessionId: null,
        failure: null,
      },
    ]);
  });

  it('stores the session id as sent, untrimmed, and the failure of each outcome', async () => {
    const first = await claimed(1);
    await t.complete(first.token, first.run, {
      ...FAILED,
      failure: 'x'.repeat(600),
      sessionId: ' a b ',
    });
    expect(await t.run(first.run)).toMatchObject({
      sessionId: ' a b ',
      failure: 'x'.repeat(500),
    });
    const second = await claimed(2);
    await t.complete(second.token, second.run, {
      outcome: 'idle',
      sessionId: null,
    });
    expect(await t.run(second.run)).toMatchObject({
      sessionId: null,
      failure: 'No output for 30 minutes',
    });
    const third = await claimed(3);
    await t.complete(third.token, third.run, { outcome: 'succeeded' });
    expect(await t.run(third.run)).toMatchObject({
      sessionId: null,
      failure: null,
    });
  });

  it('accepts a session id of 200 characters, even of several code units each', async () => {
    const { token, run } = await claimed(1);
    expect(
      (await t.complete(token, run, { ...FAILED, sessionId: '😀'.repeat(200) }))
        .status,
    ).toBe(200);
    expect((await t.run(run))?.sessionId).toBe('😀'.repeat(200));
  });

  it.each([
    ['empty', ''],
    ['of 201 characters', 'x'.repeat(201)],
    ['with a NUL character', 'a\0b'],
    ['a number', 7],
    ['a list', ['a']],
    ['false', false],
  ])('answers 400 to a session id %s', async (_name, sessionId) => {
    const { token, run } = await claimed(1);
    expect(await t.complete(token, run, { ...FAILED, sessionId })).toEqual({
      status: 400,
      body: { error: 'Invalid completion' },
    });
    expect((await t.run(run))?.outcome).toBeNull();
  });

  it('ignores a session id sent again to an ended run', async () => {
    const { token, run } = await claimed(1);
    await t.complete(token, run, { ...FAILED, sessionId: 'first' });
    expect(
      await t.complete(token, run, { ...FAILED, sessionId: 'second' }),
    ).toEqual({ status: 200, body: {} });
    expect((await t.run(run))?.sessionId).toBe('first');
  });

  it('keeps no session id on a run its lease ended, and gives it its job failure', async () => {
    const { run, id } = await claimed(1);
    await endExpiredRuns(t.h.db, at(60 * 60_000));
    expect(await t.run(run)).toMatchObject({
      outcome: 'lost',
      sessionId: null,
      failure: 'Runner box-1 stopped responding',
    });
    expect(await detail(id)).toMatchObject([
      { sessionId: null, failure: 'Runner box-1 stopped responding' },
    ]);
  });

  it('gives a run of an older runner, with no session id, null', async () => {
    const { token, run } = await claimed(1);
    await t.complete(token, run, { outcome: 'succeeded' });
    expect((await t.run(run))?.sessionId).toBeNull();
  });
});
