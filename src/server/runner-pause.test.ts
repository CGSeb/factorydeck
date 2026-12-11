import { describe, expect, it } from 'vitest';
import { leaseSweep } from '../runners/lease.ts';
import { bearer } from '../test/cli-client.ts';
import { at } from '../test/jobs.ts';
import { runnerRunsTest } from '../test/runner-runs.ts';

const t = runnerRunsTest();
const MINUTES = 60_000;
const UNTIL = '2026-03-12T15:30:00.000Z';
const UNTIL_REFUSED = {
  status: 400,
  body: { error: 'Until must be a time or null', field: 'until' },
};

function pausePath(run: number | string): string {
  return `/api/cli/runner/runs/${String(run)}/pause`;
}

async function started(
  machine = 'laptop',
): Promise<{ token: string; instance: string; id: number; run: number }> {
  const { token, instance } = await t.runner(machine);
  const id = await t.addJob({ issueNumber: 1 });
  const answer = await t.claim(token, { instance });
  return {
    token,
    instance,
    id,
    run: (answer.body as { run: { id: number } }).run.id,
  };
}

describe('POST /api/cli/runner/runs/<id>/pause', () => {
  it('stores the time on the run, ignoring unknown fields, and clears it with null', async () => {
    const { token, run } = await started();
    expect(await t.pause(token, run, { until: UNTIL, extra: 1 })).toEqual({
      status: 200,
      body: {},
    });
    expect((await t.run(run))?.pausedUntil).toEqual(new Date(UNTIL));
    expect(
      await t.pause(token, run, { until: '2026-03-12T17:30:00+02:00' }),
    ).toEqual({ status: 200, body: {} });
    expect((await t.run(run))?.pausedUntil).toEqual(new Date(UNTIL));
    expect(await t.pause(token, run, { until: null })).toEqual({
      status: 200,
      body: {},
    });
    expect((await t.run(run))?.pausedUntil).toBeNull();
  });

  it('stores a past time as sent', async () => {
    const { token, run } = await started();
    const past = '2020-01-01T00:00:00.000Z';
    expect((await t.pause(token, run, { until: past })).status).toBe(200);
    expect((await t.run(run))?.pausedUntil).toEqual(new Date(past));
  });

  it.each([
    ['a missing until', {}],
    ['a date alone', { until: '2026-03-12' }],
    ['a time with no zone', { until: '2026-03-12T15:30:00' }],
    ['a text', { until: 'tomorrow' }],
    ['an empty text', { until: '' }],
    ['a number', { until: 1_773_329_400_000 }],
    ['a boolean', { until: false }],
    ['an object', { until: { at: UNTIL } }],
    ['a list', { until: [UNTIL] }],
  ])('refuses %s with a 400 and keeps the stored time', async (_, body) => {
    const { token, run } = await started();
    await t.pause(token, run, { until: UNTIL });
    expect(await t.pause(token, run, body)).toEqual(UNTIL_REFUSED);
    expect((await t.run(run))?.pausedUntil).toEqual(new Date(UNTIL));
  });

  it('refuses a body that is not an object with a 400', async () => {
    const { token, run } = await started();
    expect(await t.pause(token, run, [UNTIL])).toEqual(UNTIL_REFUSED);
  });

  it('answers the shared refusals first: token, body type, body size, database', async () => {
    const { token, run } = await started();
    expect(await t.pause('wrong', run, { until: 'bad' })).toEqual({
      status: 401,
      body: { error: 'Run factorydeck login' },
    });
    const notJson = await t.h.app().request(pausePath(run), {
      method: 'POST',
      headers: { 'content-type': 'text/plain', ...bearer(token) },
      body: 'x',
    });
    expect(notJson.status).toBe(415);
    const tooLarge = await t.cli.post(
      pausePath(run),
      { until: UNTIL, padding: 'x'.repeat(1024 * 1024) },
      bearer(token),
    );
    expect(tooLarge.status).toBe(413);
    const down = await t.h.app(false).request(pausePath(run), {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...bearer(token) },
      body: JSON.stringify({ until: 'bad' }),
    });
    expect(down.status).toBe(503);
    expect(await down.json()).toEqual({
      status: 'unreachable',
      refreshSeconds: 10,
    });
    expect((await t.run(run))?.pausedUntil).toBeNull();
  });

  it('answers 404 for a run that is not its own and 409 for an ended run, before the body check', async () => {
    const { token, run } = await started();
    const other = await t.runner('other');
    for (const [runner, id] of [
      [other.token, run],
      [token, 9_999],
    ] as const) {
      expect(await t.pause(runner, id, { until: 'bad' })).toEqual({
        status: 404,
        body: { error: 'Run not found' },
      });
    }
    expect(
      (await t.cli.post(pausePath('abc'), { until: UNTIL }, bearer(token)))
        .status,
    ).toBe(404);
    await t.complete(token, run, { outcome: 'succeeded', exitCode: 0 });
    expect(await t.pause(token, run, { until: 'bad' })).toEqual({
      status: 409,
      body: { error: 'This run has ended' },
    });
    expect(await t.pause(token, run, { until: UNTIL })).toEqual({
      status: 409,
      body: { error: 'This run has ended' },
    });
    expect((await t.run(run))?.pausedUntil).toBeNull();
  });
});

describe('the end of a paused run', () => {
  it('clears the pause time when the runner completes the run', async () => {
    const { token, run } = await started();
    await t.pause(token, run, { until: UNTIL });
    await t.complete(token, run, { outcome: 'failed', exitCode: 1 });
    expect(await t.run(run)).toMatchObject({
      outcome: 'failed',
      pausedUntil: null,
    });
  });

  it('clears the pause time when the lease ends', async () => {
    const { token, run } = await started();
    await t.pause(token, run, { until: UNTIL });
    const sweep = leaseSweep(
      t.h.db,
      () => Promise.resolve(true),
      () => t.h.clock,
    );
    await sweep();
    t.cli.later(20 * MINUTES);
    await sweep();
    expect(await t.run(run)).toMatchObject({
      outcome: 'lost',
      pausedUntil: null,
    });
  });

  it('clears the pause time when the runner restarted', async () => {
    const { token, run } = await started();
    await t.pause(token, run, { until: UNTIL });
    t.cli.later(MINUTES);
    await t.beat(token, { instance: 'restarted-instance-0001', runs: [run] });
    expect(await t.run(run)).toMatchObject({
      outcome: 'lost',
      endedAt: at(MINUTES),
      pausedUntil: null,
    });
  });
});

interface JobAnswer {
  id: number;
  state: string;
  pausedUntil: string | null;
}

async function listed(): Promise<JobAnswer[]> {
  const answer = await t.send('GET', '/api/jobs');
  return (answer.body as { jobs: JobAnswer[] }).jobs;
}

async function detailOf(id: number): Promise<JobAnswer> {
  const answer = await t.send('GET', `/api/jobs/${String(id)}`);
  return (answer.body as { job: JobAnswer }).job;
}

describe('pausedUntil in the jobs API', () => {
  it('gives the pause time of the running job, which stays running, else null', async () => {
    const { token, id, run } = await started();
    const queued = await t.addJob({ issueNumber: 2 });
    await t.pause(token, run, { until: UNTIL });
    const jobs = await listed();
    expect(jobs.find((job) => job.id === id)).toMatchObject({
      state: 'running',
      pausedUntil: UNTIL,
    });
    expect(jobs.find((job) => job.id === queued)).toMatchObject({
      state: 'queued',
      pausedUntil: null,
    });
    expect(await detailOf(id)).toMatchObject({
      state: 'running',
      pausedUntil: UNTIL,
    });
    const counts = await t.send('GET', '/api/jobs');
    expect((counts.body as { counts: unknown }).counts).toEqual({
      all: 2,
      queued: 1,
      running: 1,
      ended: 0,
      succeeded: 0,
      failed: 0,
      cancelled: 0,
    });
    await t.pause(token, run, { until: null });
    expect((await detailOf(id)).pausedUntil).toBeNull();
    await t.pause(token, run, { until: UNTIL });
    await t.complete(token, run, { outcome: 'succeeded', exitCode: 0 });
    expect(await detailOf(id)).toMatchObject({
      state: 'succeeded',
      pausedUntil: null,
    });
  });
});
