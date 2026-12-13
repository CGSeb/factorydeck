import { describe, expect, it } from 'vitest';
import { endExpiredRuns } from '../runners/lease.ts';
import { SHOP, at } from '../test/jobs.ts';
import { runnerRunsTest } from '../test/runner-runs.ts';
import { addWebhook, deliveriesOf } from '../test/webhooks.ts';

const t = runnerRunsTest();
const MINUTES = 60_000;
const FAILED = { outcome: 'failed', exitCode: 1, failure: 'Tests failed' };

async function claimedJob(
  machine: string,
  issueNumber = 12,
): Promise<{ token: string; instance: string; id: number; run: number }> {
  const { token, instance } = await t.runner(machine, {
    agents: ['claude-code', 'codex'],
  });
  const id = await t.addJob({ issueNumber });
  const answer = await t.claim(token, { instance });
  t.cli.later(MINUTES);
  return {
    token,
    instance,
    id,
    run: (answer.body as { run: { id: number } }).run.id,
  };
}

function subscribed(): Promise<number> {
  return addWebhook(t.h.db, t.shopId, { events: ['job-failed'] });
}

function expected(
  { id, run }: { id: number; run: number },
  failure: string,
  runner = 'laptop',
) {
  return {
    title: 'Build failed · #12 Checkout page',
    lines: [failure, `Run 1 on ${runner}`],
    links: [
      { label: 'Open the job', path: `/jobs/${String(id)}` },
      { label: 'Open the issue', path: '/features/12?project=shop' },
    ],
    data: {
      jobId: id,
      runId: run,
      run: 1,
      kind: 'build',
      issue: { reference: '12', title: 'Checkout page' },
      failure,
      runner,
      automatic: false,
    },
  };
}

describe('the job-failed event', () => {
  it('queues the message once when the runner completes a run failed, due at once', async () => {
    const hook = await subscribed();
    await t.issue(SHOP, 12, { title: 'Checkout page' });
    const job = await claimedJob('laptop');
    expect((await t.complete(job.token, job.run, FAILED)).status).toBe(200);
    expect((await t.complete(job.token, job.run, FAILED)).status).toBe(200);
    expect(await deliveriesOf(t.h.db)).toMatchObject([
      {
        webhookId: hook,
        event: 'job-failed',
        eventKey: `job-failed:${String(job.run)}`,
        message: expected(job, 'Tests failed'),
        createdAt: at(MINUTES),
        nextAttemptAt: at(MINUTES),
        attempts: 0,
      },
    ]);
  });

  it('queues the message of an idle run', async () => {
    await subscribed();
    await t.issue(SHOP, 12, { title: 'Checkout page' });
    const job = await claimedJob('laptop');
    await t.complete(job.token, job.run, { outcome: 'idle' });
    const [delivery] = await deliveriesOf(t.h.db);
    expect(delivery?.message).toEqual(
      expected(job, 'No output for 30 minutes'),
    );
  });

  it('queues the message of a run whose lease expired', async () => {
    await subscribed();
    await t.issue(SHOP, 12, { title: 'Checkout page' });
    const job = await claimedJob('laptop');
    await endExpiredRuns(t.h.db, at(20 * MINUTES));
    await endExpiredRuns(t.h.db, at(21 * MINUTES));
    expect(await deliveriesOf(t.h.db)).toMatchObject([
      {
        eventKey: `job-failed:${String(job.run)}`,
        message: expected(job, 'Runner laptop stopped responding'),
        createdAt: at(20 * MINUTES),
      },
    ]);
  });

  it('queues the message of a run lost when its runner restarted', async () => {
    await subscribed();
    await t.issue(SHOP, 12, { title: 'Checkout page' });
    const job = await claimedJob('laptop');
    await t.beat(job.token, { instance: 'restarted-instance-0001' });
    expect(await deliveriesOf(t.h.db)).toMatchObject([
      {
        eventKey: `job-failed:${String(job.run)}`,
        message: expected(job, 'Runner laptop was restarted'),
      },
    ]);
  });

  it('queues the message of a completion failed even with a cancel asked', async () => {
    await subscribed();
    await t.issue(SHOP, 12, { title: 'Checkout page' });
    const job = await claimedJob('laptop');
    await t.send('POST', `/api/jobs/${String(job.id)}/cancel`);
    await t.complete(job.token, job.run, FAILED);
    expect((await t.stored(job.id))?.state).toBe('failed');
    expect(await deliveriesOf(t.h.db)).toHaveLength(1);
  });

  it('queues nothing for a lost run with a cancel asked', async () => {
    await subscribed();
    const job = await claimedJob('laptop');
    await t.send('POST', `/api/jobs/${String(job.id)}/cancel`);
    await endExpiredRuns(t.h.db, at(20 * MINUTES));
    expect((await t.stored(job.id))?.state).toBe('cancelled');
    expect(await deliveriesOf(t.h.db)).toEqual([]);
  });

  it('queues nothing for a job that succeeded or was cancelled', async () => {
    await subscribed();
    const succeeded = await claimedJob('laptop', 1);
    await t.complete(succeeded.token, succeeded.run, { outcome: 'succeeded' });
    const onRunner = await claimedJob('desktop', 2);
    await t.complete(onRunner.token, onRunner.run, { outcome: 'cancelled' });
    const asked = await claimedJob('server', 3);
    await t.send('POST', `/api/jobs/${String(asked.id)}/cancel`);
    await t.complete(asked.token, asked.run, { outcome: 'cancelled' });
    const queued = await t.addJob({ issueNumber: 4 });
    await t.send('POST', `/api/jobs/${String(queued)}/cancel`);
    expect((await t.stored(queued))?.state).toBe('cancelled');
    expect(await deliveriesOf(t.h.db)).toEqual([]);
  });

  it('queues a new message when the job run again fails too', async () => {
    await subscribed();
    await t.issue(SHOP, 12, { title: 'Checkout page' });
    const first = await claimedJob('laptop');
    await t.complete(first.token, first.run, FAILED);
    expect(
      (await t.send('POST', `/api/jobs/${String(first.id)}/rerun`)).status,
    ).toBe(200);
    const answer = await t.claim(first.token, { instance: first.instance });
    const second = (answer.body as { run: { id: number } }).run.id;
    await t.complete(first.token, second, FAILED);
    const deliveries = await deliveriesOf(t.h.db);
    expect(deliveries.map((row) => row.eventKey)).toEqual([
      `job-failed:${String(first.run)}`,
      `job-failed:${String(second)}`,
    ]);
    expect(deliveries[1]?.message).toMatchObject({
      lines: ['Tests failed', 'Run 2 on laptop'],
      data: { runId: second, run: 2 },
    });
  });
});
