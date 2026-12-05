import { describe, expect, it } from 'vitest';
import type { Reply } from './test/fake-server.ts';
import {
  RUN,
  type SentEvent,
  acceptRuns,
  claims,
  completeKey,
  completed,
  eventsKey,
  fakeClaude,
  jobTest,
  makeRemote,
  open,
  passUntil,
  routesOf,
  start,
  stop,
  text,
} from './test/job-fixtures.ts';
import { BEAT, WARNING } from './test/runner-fixtures.ts';

const t = jobTest();

function replies(key: string, list: Reply[]): void {
  let index = 0;
  t.server.route(key, (received) => {
    const reply = list[index];
    index += 1;
    if (reply !== undefined) return reply;
    if (key === completeKey()) return { status: 200, body: {} };
    const events = (received.body as { events: SentEvent[] }).events;
    return { status: 200, body: { cursor: events.at(-1)?.sequence ?? 0 } };
  });
}

function batches(): SentEvent[][] {
  return routesOf(t, eventsKey()).map(
    (received) => (received.body as { events: SentEvent[] }).events,
  );
}

async function laterBeatLists(runs: number[]): Promise<void> {
  const before = routesOf(t, BEAT).length;
  await passUntil(t, 30_000, () =>
    expect(
      routesOf(t, BEAT)
        .slice(before)
        .map((beat) => (beat.body as { runs: number[] }).runs),
    ).toContainEqual(runs),
  );
}

async function job(script: string): Promise<void> {
  await makeRemote(t);
  await fakeClaude(t, script);
  claims(t, [RUN]);
  acceptRuns(t);
}

describe('factorydeck runner start: sending events', () => {
  it('sends the same batch again after an outage, waiting as the heartbeat does', async () => {
    await job(`${text('One')}\nexit 0`);
    replies(eventsKey(), [{ status: 503 }, { status: 500 }]);
    void start(t);
    await passUntil(t, [1000, 5000, 10_000], () =>
      expect(routesOf(t, completeKey()).length).toBeGreaterThan(0),
    );
    const sent = batches();
    expect(sent).toHaveLength(3);
    expect(sent[1]).toEqual(sent[0]);
    expect(sent[2]).toEqual(sent[0]);
    expect(sent[0]?.map((event) => event.message)).toEqual(['One']);
    expect(t.clock.sleeps).toEqual(expect.arrayContaining([5000, 10_000]));
  });

  it('drops a refused batch, says so once and numbers the next batch without a gap', async () => {
    await job(
      `${text('One')}\nwait_for two\n${text('Two')}\nwait_for three\n${text('Three')}\nexit 0`,
    );
    replies(eventsKey(), [
      { status: 400, body: { error: 'Invalid event' } },
      { status: 409, body: { error: 'Events after 0 are missing' } },
    ]);
    void start(t);
    await passUntil(t, 1000, () => expect(batches()).toHaveLength(1));
    await open(t, 'two');
    await passUntil(t, 1000, () => expect(batches()).toHaveLength(2));
    await open(t, 'three');
    await passUntil(t, 1000, () =>
      expect(routesOf(t, completeKey()).length).toBeGreaterThan(0),
    );
    expect(
      batches().map((batch) =>
        batch.map((event) => `${String(event.sequence)} ${event.message}`),
      ),
    ).toEqual([['1 One'], ['1 Two'], ['1 Three']]);
    const ran = await stop(t);
    expect(ran.stderr).toEqual([
      WARNING,
      '#12 widgets (build): events refused: Invalid event',
    ]);
  });

  it.each([
    [{ status: 404, body: { error: 'Run not found' } }],
    [{ status: 409, body: { error: 'This run has ended' } }],
  ])(
    'handles a run whose events are answered %j like a drop',
    async (reply) => {
      await job(`${text('One')}\nwait_for never`);
      replies(eventsKey(), [reply]);
      void start(t);
      await passUntil(t, 1000, () => expect(batches()).toHaveLength(1));
      await laterBeatLists([]);
      const ran = await stop(t);
      expect(routesOf(t, completeKey())).toEqual([]);
      expect(ran.stdout.filter((out) => out.startsWith('#12'))).toEqual([
        '#12 widgets (build): started',
      ]);
    },
  );
});

describe('factorydeck runner start: completing a run', () => {
  it('tries the completion again on an outage and keeps the run in its heartbeats meanwhile', async () => {
    await job('exit 0');
    let down = true;
    t.server.route(completeKey(), () =>
      down ? { status: 503 } : { status: 200, body: {} },
    );
    void start(t);
    await passUntil(t, [1000, 5000, 10_000], () =>
      expect(routesOf(t, completeKey()).length).toBeGreaterThan(2),
    );
    await laterBeatLists([41]);
    down = false;
    await laterBeatLists([]);
    expect(t.clock.sleeps).toEqual(expect.arrayContaining([5000, 10_000]));
  });

  it.each([404, 409])(
    'counts a completion answered %i as done',
    async (status) => {
      await job('exit 0');
      t.server.route(completeKey(), () => ({
        status,
        body: { error: 'This run has ended' },
      }));
      void start(t);
      await passUntil(t, 1000, () =>
        expect(routesOf(t, completeKey()).length).toBeGreaterThan(0),
      );
      await laterBeatLists([]);
      await laterBeatLists([]);
      expect(routesOf(t, completeKey())).toHaveLength(1);
    },
  );

  it('masks the result and the failure, and cuts them to 4000 and 500 characters', async () => {
    await job(
      `${text(`token ghp_abcdefghijklmnopqrstuvwxyz0123456789 ${'r'.repeat(5000)}`)}\nexit 7`,
    );
    void start(t);
    const completion = (await completed(t)) as {
      result: string;
      failure: string;
    };
    expect(completion.result).not.toContain(
      'ghp_abcdefghijklmnopqrstuvwxyz0123456789',
    );
    expect(completion.result).toContain('[secret]');
    expect(completion.result).toHaveLength(4000);
    expect(completion.result.endsWith('…')).toBe(true);
    expect(completion.failure).toBe('Claude Code exited with code 7');
  });
});
