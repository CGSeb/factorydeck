import { describe, expect, it } from 'vitest';
import { runner } from '../db/schema.ts';
import { endExpiredRuns, leaseSweep } from '../runners/lease.ts';
import { DAY_MS, START } from '../test/auth-app.ts';
import { at } from '../test/jobs.ts';
import { BEAT, HEARTBEAT_PATH } from '../test/runner-heartbeat.ts';
import { jobState } from '../test/runner-runs.ts';
import { TOKENS, runnerTokenTest } from '../test/runner-tokens.ts';

const t = runnerTokenTest();
const CLAIM = '/api/cli/runner/claim';
const TIME = '2026-03-12T10:00:00.000Z';

interface Listed {
  id: number;
  name: string;
  online: boolean;
  account: { id: number; name: string };
  runnerToken: { id: number; name: string } | null;
}

async function listed(): Promise<Listed[]> {
  return ((await t.request('/api/runners')).body as { runners: Listed[] })
    .runners;
}

async function claimed(
  token: string,
  name: string,
  instance: string,
): Promise<number> {
  const answer = await t.withToken(token, CLAIM, {
    runner: name,
    body: { instance },
  });
  expect(answer.status).toBe(200);
  return (answer.body as { run: { id: number } }).run.id;
}

describe('a runner of a runner token', () => {
  it('beats, claims, sends events and completes a job', async () => {
    const { token } = await t.createToken('Fleet');
    const { instance, runnerId } = await t.tokenRunner(token, 'box-1');
    const id = await t.addJob({ issueNumber: 1 });
    const run = await claimed(token, 'box-1', instance);
    expect(await t.run(run)).toMatchObject({ runnerId, runnerName: 'box-1' });
    expect(
      await t.withToken(token, `/api/cli/runner/runs/${String(run)}/events`, {
        runner: 'box-1',
        body: {
          events: [{ sequence: 1, time: TIME, kind: 'text', message: 'hi' }],
        },
      }),
    ).toEqual({ status: 200, body: { cursor: 1 } });
    expect(
      await t.withToken(token, `/api/cli/runner/runs/${String(run)}/events`, {
        runner: 'box-2',
        body: { events: [] },
      }),
    ).toEqual({ status: 404, body: { error: 'Run not found' } });
    t.cli.later(60_000);
    expect(
      await t.withToken(token, `/api/cli/runner/runs/${String(run)}/complete`, {
        runner: 'BOX-1',
        body: {
          outcome: 'succeeded',
          exitCode: 0,
          result: 'Done',
          failure: null,
        },
      }),
    ).toEqual({ status: 200, body: {} });
    expect(await jobState(t, id)).toEqual({
      state: 'succeeded',
      result: 'Done',
      failure: null,
      finishedAt: at(60_000),
    });
  });

  it('keeps two runners of one token with different names, both online', async () => {
    const { id, token } = await t.createToken('Fleet');
    const one = await t.tokenRunner(token, 'box-1');
    const two = await t.tokenRunner(token, 'box-2');
    expect(one.runnerId).not.toBe(two.runnerId);
    expect(await listed()).toEqual([
      expect.objectContaining({
        id: one.runnerId,
        name: 'box-1',
        online: true,
        account: { id: t.bob.id, name: 'Bob' },
        runnerToken: { id, name: 'Fleet' },
      }),
      expect.objectContaining({
        id: two.runnerId,
        name: 'box-2',
        online: true,
        runnerToken: { id, name: 'Fleet' },
      }),
    ]);
  });

  it('lets runners of different tokens share a name', async () => {
    const first = await t.createToken('First');
    const second = await t.createToken('Second');
    await t.tokenRunner(first.token, 'box');
    await t.tokenRunner(second.token, 'box');
    expect((await listed()).map(({ name }) => name)).toEqual(['box', 'box']);
  });

  it('lists runners of tokens beside runners of connections', async () => {
    const { token } = await t.createToken('Fleet');
    await t.runner('laptop');
    await t.tokenRunner(token, 'box');
    expect(
      (await listed()).map(({ name, account, runnerToken }) => ({
        name,
        account: account.name,
        token: runnerToken?.name ?? null,
      })),
    ).toEqual([
      { name: 'box', account: 'Bob', token: 'Fleet' },
      { name: 'laptop', account: 'Ada', token: null },
    ]);
  });

  it('treats a name differing only by letter case as the same runner, keeping its spelling', async () => {
    const { token } = await t.createToken('Fleet');
    const { instance, runnerId } = await t.tokenRunner(token, 'Box-1');
    expect(
      await t.withToken(token, HEARTBEAT_PATH, {
        runner: 'box-1',
        body: { ...BEAT, instance, start: false },
      }),
    ).toMatchObject({ status: 200, body: { runnerId } });
    expect((await listed()).map(({ name }) => name)).toEqual(['Box-1']);
  });

  it('is taken over by another instance under its name, as a connection runner is', async () => {
    const { token } = await t.createToken('Fleet');
    const first = await t.tokenRunner(token, 'box');
    const id = await t.addJob({ issueNumber: 1 });
    await claimed(token, 'box', first.instance);
    expect(
      await t.withToken(token, HEARTBEAT_PATH, {
        runner: 'box',
        body: { ...BEAT, instance: 'other-instance-0001', start: false },
      }),
    ).toEqual({
      status: 409,
      body: { error: 'This runner was restarted elsewhere' },
    });
    const second = await t.tokenRunner(token, 'box');
    expect(second.runnerId).toBe(first.runnerId);
    expect((await jobState(t, id)).failure).toBe('Runner box was restarted');
  });

  it('is removed like a runner of a connection, and comes back on its next heartbeat', async () => {
    const { token } = await t.createToken('Fleet');
    const { runnerId } = await t.tokenRunner(token, 'box');
    const path = `/api/runners/${String(runnerId)}`;
    expect(await t.request(path, { method: 'DELETE' })).toEqual({
      status: 409,
      body: { error: 'box is online' },
    });
    t.cli.later(90_000);
    expect(await t.request(path, { method: 'DELETE' })).toEqual({
      status: 204,
      body: null,
    });
    expect(await listed()).toEqual([]);
    const back = await t.tokenRunner(token, 'box');
    expect(back.runnerId).not.toBe(runnerId);
  });

  it('loses its runs when its token is deleted: they end lost when their lease passes', async () => {
    const { id: tokenId, token } = await t.createToken('Fleet');
    const { instance } = await t.tokenRunner(token, 'box');
    const id = await t.addJob({ issueNumber: 1 });
    const run = await claimed(token, 'box', instance);
    await t.request(`${TOKENS}/${String(tokenId)}`, { method: 'DELETE' });
    expect(await t.run(run)).toMatchObject({
      runnerId: null,
      runnerName: 'box',
      endedAt: null,
    });
    expect(
      await t.withToken(token, HEARTBEAT_PATH, {
        runner: 'box',
        body: { ...BEAT, instance },
      }),
    ).toEqual({ status: 401, body: { error: 'Run factorydeck login' } });
    t.cli.later(10 * 60_000 + 1);
    await endExpiredRuns(t.h.db, t.h.clock);
    expect(await t.run(run)).toMatchObject({ outcome: 'lost' });
    expect(await jobState(t, id)).toMatchObject({
      state: 'failed',
      failure: 'Runner box stopped responding',
    });
  });

  it('counts as deleted after 30 days unseen, is deleted, and comes back on its next heartbeat', async () => {
    const { token } = await t.createToken('Fleet');
    const { runnerId } = await t.tokenRunner(token, 'box');
    t.cli.later(30 * DAY_MS - 1);
    expect((await listed()).map(({ id }) => id)).toEqual([runnerId]);
    t.cli.later(1);
    expect(await listed()).toEqual([]);
    expect(
      (
        await t.request(`/api/runners/${String(runnerId)}`, {
          method: 'DELETE',
        })
      ).status,
    ).toBe(404);
    await leaseSweep(
      t.h.db,
      () => Promise.resolve(true),
      () => t.h.clock,
    )();
    expect(await t.h.db.select({ id: runner.id }).from(runner)).toEqual([]);
    const back = await t.tokenRunner(token, 'box');
    expect(back.runnerId).not.toBe(runnerId);
    expect(
      (await t.h.db.select({ startedAt: runner.startedAt }).from(runner))[0]
        ?.startedAt,
    ).toEqual(new Date(START.getTime() + 30 * DAY_MS));
  });

  it('starts over on a heartbeat after 30 days unseen, before any sweep', async () => {
    const { token } = await t.createToken('Fleet');
    const { runnerId } = await t.tokenRunner(token, 'box');
    t.cli.later(30 * DAY_MS);
    const back = await t.tokenRunner(token, 'box');
    expect(back.runnerId).not.toBe(runnerId);
  });
});
