import { describe, expect, it } from 'vitest';
import { cliConnection, runner } from '../db/schema.ts';
import { DAY_MS, START } from '../test/auth-app.ts';
import { bearer } from '../test/cli-client.ts';
import {
  BEAT,
  INSTANCE,
  LATER_BEAT,
  RESTARTED,
  RUN_LOGIN,
  answer,
  heartbeatTest,
} from '../test/runner-heartbeat.ts';
import { waitForLockWaiter } from '../test/team-status.ts';

const t = heartbeatTest();

describe('the first heartbeat of a connection', () => {
  it('creates its runner under the machine name, whatever its start', async () => {
    const token = await t.connect(t.cookie, 'build-box');
    const response = await t.beat(token, LATER_BEAT);
    expect(await answer(response)).toEqual({
      status: 200,
      body: {
        runnerId: await t.runnerId(),
        heartbeatSeconds: 30,
        cancel: [],
        drop: [],
      },
    });
    expect(await t.runners()).toEqual([
      {
        name: 'build-box',
        instance: INSTANCE,
        version: '2.2.0',
        agents: ['claude-code'],
        labels: [],
        slots: 2,
        startedAt: START,
        lastSeenAt: START,
      },
    ]);
  });

  it('normalises the lists and ignores unknown fields', async () => {
    const token = await t.connect(t.cookie);
    const response = await t.beat(token, {
      ...BEAT,
      version: '  2.2.0-beta ',
      agents: [' Codex', 'claude-code', 'codex'],
      labels: ['Zeta', 'gpu', 'b.1', 'GPU', 'a_2'],
      shiny: true,
    });
    expect(response.status).toBe(200);
    expect(await t.runners()).toMatchObject([
      {
        version: '2.2.0-beta',
        agents: ['codex', 'claude-code'],
        labels: ['a_2', 'b.1', 'gpu', 'zeta'],
      },
    ]);
  });
});

describe('a later heartbeat', () => {
  it('updates what the runner reports and when it was seen, keeping its name and start', async () => {
    const token = await t.connect(t.cookie, 'laptop');
    const id = (await t.beat(token, BEAT)).status;
    expect(id).toBe(200);
    t.later(45_000);
    const response = await t.beat(token, {
      ...LATER_BEAT,
      version: '2.3.0',
      agents: [],
      labels: ['gpu'],
      slots: 4,
    });
    expect(response.status).toBe(200);
    expect(await t.runners()).toEqual([
      {
        name: 'laptop',
        instance: INSTANCE,
        version: '2.3.0',
        agents: [],
        labels: ['gpu'],
        slots: 4,
        startedAt: START,
        lastSeenAt: new Date(START.getTime() + 45_000),
      },
    ]);
  });

  it('answers 409 to the old process of a restarted runner and changes nothing', async () => {
    const token = await t.connect(t.cookie);
    await t.beat(token, BEAT);
    t.later(10_000);
    const before = await t.runners();
    const response = await t.beat(token, {
      ...LATER_BEAT,
      instance: RESTARTED,
    });
    expect(await answer(response)).toEqual({
      status: 409,
      body: { error: 'This runner was restarted elsewhere' },
    });
    expect(await t.runners()).toEqual(before);
  });

  it('counts as a use of the connection', async () => {
    const token = await t.connect(t.cookie);
    t.later(5 * 60_000);
    await t.beat(token, BEAT);
    const [row] = await t.h.db
      .select({ lastUsedAt: cliConnection.lastUsedAt })
      .from(cliConnection);
    expect(row?.lastUsedAt).toEqual(new Date(START.getTime() + 5 * 60_000));
  });
});

describe('runners and their connection', () => {
  it('handles racing first heartbeats one at a time, the second as a later one', async () => {
    const token = await t.connect(t.cookie);
    const responses = await Promise.all([
      t.beat(token, LATER_BEAT),
      t.beat(token, { ...LATER_BEAT, instance: RESTARTED }),
    ]);
    expect(
      responses.map((response) => response.status).toSorted((a, b) => a - b),
    ).toEqual([200, 409]);
    expect(await t.runners()).toHaveLength(1);
    const same = await Promise.all([
      t.beat(token, LATER_BEAT),
      t.beat(token, LATER_BEAT),
    ]);
    expect(same.map((response) => response.status)).toEqual([200, 200]);
    expect(await t.runners()).toHaveLength(1);
  });

  it('answers 401 and stores nothing when the connection is deleted while its heartbeat waits', async () => {
    const token = await t.connect(t.cookie);
    let pending: Promise<Response> | undefined;
    await t.h.db.transaction(async (tx) => {
      await tx.delete(cliConnection);
      pending = t.beat(token, BEAT);
      await waitForLockWaiter(tx);
    });
    const response = await pending;
    if (response === undefined) throw new Error('No heartbeat sent');
    expect(await answer(response)).toEqual({ status: 401, body: RUN_LOGIN });
    expect(await t.runners()).toEqual([]);
  });

  it('deletes the runner with its connection at logout', async () => {
    const token = await t.connect(t.cookie);
    await t.beat(token, BEAT);
    expect((await t.post('/api/cli/logout', {}, bearer(token))).status).toBe(
      204,
    );
    expect(await t.runners()).toEqual([]);
  });

  it('deletes the runner of a connection past its lifetime at its next heartbeat, answering 401', async () => {
    const token = await t.connect(t.cookie);
    await t.beat(token, BEAT);
    t.later(30 * DAY_MS);
    expect(await answer(await t.beat(token, BEAT))).toEqual({
      status: 401,
      body: RUN_LOGIN,
    });
    expect(await t.runners()).toEqual([]);
    expect(await t.h.db.select().from(cliConnection)).toEqual([]);
  });

  it('creates the runner again under the current machine after it was removed', async () => {
    const token = await t.connect(t.cookie, 'laptop');
    await t.beat(token, BEAT);
    await t.h.db.delete(runner);
    await t.h.db.update(cliConnection).set({ machine: 'renamed' });
    expect((await t.beat(token, LATER_BEAT)).status).toBe(200);
    expect(await t.runners()).toMatchObject([{ name: 'renamed' }]);
  });
});
