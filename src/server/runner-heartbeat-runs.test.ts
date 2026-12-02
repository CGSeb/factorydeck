import { describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { project } from '../db/schema.ts';
import { at } from '../test/jobs.ts';
import { jobState, runnerRunsTest } from '../test/runner-runs.ts';

const t = runnerRunsTest();
const MINUTES = 60_000;

async function claimed(token: string, instance: string): Promise<number> {
  const answer = await t.claim(token, { instance });
  return (answer.body as { run: { id: number } }).run.id;
}

describe('the runs of a heartbeat', () => {
  it('renews the lease of the listed runs of this runner that have not ended', async () => {
    const { token, instance } = await t.runner('laptop');
    await t.addJob({ issueNumber: 1 });
    await t.addJob({ issueNumber: 2 });
    const first = await claimed(token, instance);
    const second = await claimed(token, instance);
    t.cli.later(4 * MINUTES);
    const answer = await t.beat(token, {
      instance,
      start: false,
      runs: [first, first],
    });
    expect(answer).toMatchObject({
      status: 200,
      body: { cancel: [], drop: [] },
    });
    expect((await t.run(first))?.leaseExpiresAt).toEqual(at(14 * MINUTES));
    expect((await t.run(second))?.leaseExpiresAt).toEqual(at(10 * MINUTES));
  });

  it('asks to cancel its open runs whose job has a cancel requested', async () => {
    const { token, instance } = await t.runner('laptop');
    const id = await t.addJob({ issueNumber: 1 });
    await t.addJob({ issueNumber: 2 });
    const first = await claimed(token, instance);
    await claimed(token, instance);
    expect(
      (await t.send('POST', `/api/jobs/${String(id)}/cancel`)).status,
    ).toBe(200);
    const answer = await t.beat(token, { instance, start: false });
    expect(answer.body).toMatchObject({ cancel: [first], drop: [] });
    expect((await jobState(t, id)).state).toBe('running');
  });

  it('asks to drop the listed runs that are not its own, have ended or are gone', async () => {
    const { token, instance } = await t.runner('laptop');
    const other = await t.runner('other');
    await t.addJob({ issueNumber: 1 });
    await t.addJob({ issueNumber: 2 });
    await t.addJob({ issueNumber: 3 });
    const mine = await claimed(token, instance);
    const ended = await claimed(token, instance);
    const theirs = await claimed(other.token, other.instance);
    await t.complete(token, ended, { outcome: 'succeeded', exitCode: 0 });
    t.cli.later(MINUTES);
    const answer = await t.beat(token, {
      instance,
      start: false,
      runs: [9_999, theirs, ended, mine],
    });
    expect(answer.body).toMatchObject({
      cancel: [],
      drop: [ended, theirs, 9_999],
    });
    expect((await t.run(theirs))?.leaseExpiresAt).toEqual(at(10 * MINUTES));
    expect((await t.run(mine))?.leaseExpiresAt).toEqual(at(11 * MINUTES));
  });

  it('drops the runs of a removed project', async () => {
    const { token, instance } = await t.runner('laptop');
    await t.addJob({ issueNumber: 1 });
    const run = await claimed(token, instance);
    await t.h.db.delete(project).where(eq(project.id, t.shopId));
    const answer = await t.beat(token, { instance, start: false, runs: [run] });
    expect(answer.body).toMatchObject({ drop: [run] });
  });

  it('ends the open runs at once when a restarted runner takes over, and refuses its old process', async () => {
    const { token, instance } = await t.runner('laptop');
    const id = await t.addJob({ issueNumber: 1 });
    const run = await claimed(token, instance);
    t.cli.later(MINUTES);
    const restarted = 'restarted-instance-0001';
    const answer = await t.beat(token, { instance: restarted, runs: [run] });
    expect(answer.body).toMatchObject({ cancel: [], drop: [run] });
    expect(await t.run(run)).toMatchObject({
      outcome: 'lost',
      endedAt: at(MINUTES),
    });
    expect(await jobState(t, id)).toEqual({
      state: 'failed',
      failure: 'Runner laptop was restarted',
      result: null,
      finishedAt: at(MINUTES),
    });
    expect(await t.beat(token, { instance, start: false })).toEqual({
      status: 409,
      body: { error: 'This runner was restarted elsewhere' },
    });
    expect(await t.claim(token, { instance })).toEqual({
      status: 409,
      body: { error: 'This runner was restarted elsewhere' },
    });
  });

  it.each([
    ['not a list', 7],
    ['null', null],
    ['a string id', ['1']],
    ['zero', [0]],
    ['a fraction', [1.5]],
    ['17 ids', Array.from({ length: 17 }, (_, i) => i + 1)],
  ])('refuses runs that are %s', async (_name, runs) => {
    const { token, instance } = await t.runner('laptop');
    expect(await t.beat(token, { instance, runs })).toEqual({
      status: 400,
      body: { error: 'Runs must be a list of run ids', field: 'runs' },
    });
  });

  it('checks runs after labels and before slots', async () => {
    const { token, instance } = await t.runner('laptop');
    expect(
      (await t.beat(token, { instance, labels: ['-x'], runs: 'x' })).body,
    ).toMatchObject({ field: 'labels' });
    expect(
      (await t.beat(token, { instance, runs: 'x', slots: 0 })).body,
    ).toMatchObject({ field: 'runs' });
  });
});
