import { eq } from 'drizzle-orm';
import { describe, expect, it } from 'vitest';
import { account, job, jobRun } from '../db/schema.ts';
import { at } from '../test/jobs.ts';
import { jobState, runnerRunsTest } from '../test/runner-runs.ts';

const t = runnerRunsTest();
const NOW = at(60_000);

async function started(
  values: Partial<typeof job.$inferInsert> = {},
): Promise<{ token: string; run: number; id: number }> {
  const { token, instance } = await t.runner('laptop');
  const id = await t.addJob({ issueNumber: 1, ...values });
  const answer = await t.claim(token, { instance });
  t.cli.later(60_000);
  return { token, id, run: (answer.body as { run: { id: number } }).run.id };
}

describe('POST /api/cli/runner/runs/<id>/complete', () => {
  it.each([
    [
      'succeeded',
      { outcome: 'succeeded', exitCode: 0, result: 'Done', failure: 'ignored' },
      { state: 'succeeded', result: 'Done', failure: null },
    ],
    [
      'failed',
      { outcome: 'failed', exitCode: 2, result: null, failure: 'Tests failed' },
      { state: 'failed', result: null, failure: 'Tests failed' },
    ],
    [
      'idle',
      { outcome: 'idle', exitCode: null, result: null, failure: 'ignored' },
      { state: 'failed', result: null, failure: 'No output for 30 minutes' },
    ],
    [
      'cancelled without a cancel requested',
      { outcome: 'cancelled', exitCode: null, result: null, failure: null },
      { state: 'cancelled', result: null, failure: 'Cancelled on the runner' },
    ],
  ])('ends the run and its job when %s', async (_name, body, expected) => {
    const { token, run, id } = await started();
    expect(await t.complete(token, run, { ...body, extra: true })).toEqual({
      status: 200,
      body: {},
    });
    expect(await t.run(run)).toMatchObject({
      endedAt: NOW,
      outcome: body.outcome,
      exitCode: body.exitCode,
    });
    expect(await jobState(t, id)).toEqual({ ...expected, finishedAt: NOW });
  });

  it.each([
    [
      'the reason of the cancel',
      { cancelReason: "The project's remote changed", cancelRequestedBy: null },
      "The project's remote changed",
    ],
    [
      'the account that asked',
      { cancelReason: null, cancelRequestedBy: 'ada' },
      'Cancelled by Ada',
    ],
    [
      'a removed account',
      { cancelReason: null, cancelRequestedBy: 'gone' },
      'Cancelled by a removed account',
    ],
  ])(
    'a cancelled run gives its job the cancel text: %s',
    async (_name, cancel, failure) => {
      const gone = await t.h.addAccount('gone@example.test', { name: 'Gone' });
      const by =
        cancel.cancelRequestedBy === 'ada'
          ? t.ada.id
          : cancel.cancelRequestedBy === 'gone'
            ? gone
            : null;
      const { token, run, id } = await started();
      await t.h.db
        .update(job)
        .set({
          cancelRequestedAt: NOW,
          cancelRequestedBy: by,
          cancelReason: cancel.cancelReason ?? null,
        })
        .where(eq(job.id, id));
      await t.h.db.delete(account).where(eq(account.id, gone));
      await t.complete(token, run, { outcome: 'cancelled', exitCode: 130 });
      expect(await jobState(t, id)).toMatchObject({
        state: 'cancelled',
        failure,
      });
    },
  );

  it('lets the outcome of the runner win over a cancel requested meanwhile', async () => {
    const { token, run, id } = await started();
    await t.send('POST', `/api/jobs/${String(id)}/cancel`);
    await t.complete(token, run, { outcome: 'succeeded', exitCode: 0 });
    expect(await jobState(t, id)).toMatchObject({
      state: 'succeeded',
      failure: null,
    });
  });

  it('cuts the result to 4000 and the failure to 500 characters, without splitting a pair', async () => {
    const { token, run, id } = await started();
    await t.complete(token, run, {
      outcome: 'failed',
      exitCode: 1,
      result: `${'r'.repeat(3999)}😀tail`,
      failure: 'f'.repeat(600),
    });
    const stored = await jobState(t, id);
    expect(stored.result).toBe('r'.repeat(3999));
    expect(stored.failure).toBe('f'.repeat(500));
  });

  it('answers 200 again for the same completion and 409 for another one', async () => {
    const { token, run, id } = await started();
    const body = { outcome: 'failed', exitCode: 1, failure: 'first' };
    await t.complete(token, run, body);
    t.cli.later(1_000);
    expect(
      await t.complete(token, run, { ...body, failure: 'second' }),
    ).toEqual({ status: 200, body: {} });
    expect(await jobState(t, id)).toMatchObject({
      failure: 'first',
      finishedAt: NOW,
    });
    for (const other of [
      { outcome: 'failed', exitCode: 2 },
      { outcome: 'succeeded', exitCode: 1 },
    ]) {
      expect(await t.complete(token, run, other)).toEqual({
        status: 409,
        body: { error: 'This run has ended' },
      });
    }
  });

  it('answers 409 to a completion after the lease ended the run', async () => {
    const { token, run } = await started();
    await t.h.db.update(jobRun).set({ endedAt: NOW, outcome: 'lost' });
    expect(
      await t.complete(token, run, { outcome: 'succeeded', exitCode: 0 }),
    ).toEqual({ status: 409, body: { error: 'This run has ended' } });
  });

  it.each([
    ['an unknown outcome', { outcome: 'lost', exitCode: 0 }],
    ['a missing outcome', { exitCode: 0 }],
    ['an exit code that is text', { outcome: 'failed', exitCode: '1' }],
    ['a fractional exit code', { outcome: 'failed', exitCode: 1.5 }],
    ['a result that is a number', { outcome: 'failed', result: 1 }],
    ['a failure that is a list', { outcome: 'failed', failure: [] }],
    ['a failure with NUL', { outcome: 'failed', failure: 'a\u0000b' }],
  ])('refuses %s with 400, after the run check', async (_name, body) => {
    const { token, run, id } = await started();
    const other = await t.runner('other');
    expect(await t.complete(other.token, run, body)).toEqual({
      status: 404,
      body: { error: 'Run not found' },
    });
    expect(await t.complete(token, run, body)).toEqual({
      status: 400,
      body: { error: 'Invalid completion' },
    });
    expect((await jobState(t, id)).state).toBe('running');
  });

  it('answers 404 for an unknown run', async () => {
    const { token } = await started();
    expect(
      await t.complete(token, 9_999, { outcome: 'succeeded', exitCode: 0 }),
    ).toEqual({ status: 404, body: { error: 'Run not found' } });
  });
});
