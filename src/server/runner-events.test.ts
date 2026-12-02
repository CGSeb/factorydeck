import { eq } from 'drizzle-orm';
import { describe, expect, it } from 'vitest';
import { jobRun } from '../db/schema.ts';
import { bearer } from '../test/cli-client.ts';
import { runnerRunsTest } from '../test/runner-runs.ts';

const t = runnerRunsTest();
const TIME = '2026-03-12T10:00:01.000Z';
const STOPPED = 'Recording stopped after 5 MB. The run goes on.';

function event(
  sequence: number,
  message = `line ${String(sequence)}`,
  extra = {},
) {
  return { sequence, time: TIME, kind: 'text', message, ...extra };
}

async function started(): Promise<{ token: string; run: number }> {
  const { token, instance } = await t.runner('laptop');
  await t.addJob({ issueNumber: 1 });
  const answer = await t.claim(token, { instance });
  return { token, run: (answer.body as { run: { id: number } }).run.id };
}

describe('POST /api/cli/runner/runs/<id>/events', () => {
  it('stores events in order and answers the cursor', async () => {
    const { token, run } = await started();
    expect(
      await t.events(token, run, {
        events: [
          event(1, 'first', { kind: 'action', extra: 1 }),
          event(2, 'second', { time: '2026-03-12T11:00:01+01:00' }),
        ],
      }),
    ).toEqual({ status: 200, body: { cursor: 2 } });
    expect(await t.events(token, run, { events: [] })).toEqual({
      status: 200,
      body: { cursor: 2 },
    });
    expect(
      (await t.runEvents(run)).map(({ sequence, kind, message, time }) => ({
        sequence,
        kind,
        message,
        time,
      })),
    ).toEqual([
      { sequence: 1, kind: 'action', message: 'first', time: new Date(TIME) },
      { sequence: 2, kind: 'text', message: 'second', time: new Date(TIME) },
    ]);
    expect((await t.run(run))?.recordedBytes).toBe(11);
  });

  it('accepts a repeated event that is the same, and refuses one that differs or leaves a gap', async () => {
    const { token, run } = await started();
    await t.events(token, run, { events: [event(1), event(2)] });
    expect(
      await t.events(token, run, { events: [event(2), event(3)] }),
    ).toEqual({ status: 200, body: { cursor: 3 } });
    expect(
      await t.events(token, run, {
        events: [event(3), event(4)].map((sent, index) =>
          index === 0 ? { ...sent, kind: 'notice' } : sent,
        ),
      }),
    ).toEqual({
      status: 409,
      body: { error: 'Event 3 differs from the stored one' },
    });
    expect(
      await t.events(token, run, { events: [event(1, 'changed')] }),
    ).toEqual({
      status: 409,
      body: { error: 'Event 1 differs from the stored one' },
    });
    expect(
      await t.events(token, run, { events: [event(4), event(6)] }),
    ).toEqual({ status: 409, body: { error: 'Events after 3 are missing' } });
    expect(await t.runEvents(run)).toHaveLength(3);
  });

  it.each([
    ['missing events', {}],
    ['events that are not a list', { events: 'x' }],
    ['an unknown kind', { events: [event(1, 'x', { kind: 'other' })] }],
    ['a message that is not text', { events: [event(1, 'x', { message: 1 })] }],
    [
      'a message over 4000 characters',
      { events: [event(1, 'x'.repeat(4001))] },
    ],
    ['a message with NUL', { events: [event(1, 'a\u0000b')] }],
    ['a sequence of 0', { events: [event(0)] }],
    ['a sequence over the limit', { events: [event(2_147_483_648)] }],
    ['a fractional sequence', { events: [event(1.5)] }],
    ['sequences out of order', { events: [event(2), event(1)] }],
    ['a repeated sequence', { events: [event(1), event(1)] }],
    [
      'a time without offset',
      { events: [event(1, 'x', { time: '2026-03-12T10:00:00' })] },
    ],
    [
      'a time that is not a date',
      { events: [event(1, 'x', { time: '2026-02-30T10:00:00Z' })] },
    ],
  ])('refuses %s and stores nothing of the batch', async (_name, body) => {
    const { token, run } = await started();
    const batch = body as { events?: unknown };
    const sent = Array.isArray(batch.events)
      ? { events: [event(1), ...(batch.events as unknown[])] }
      : body;
    expect(await t.events(token, run, sent)).toEqual({
      status: 400,
      body: { error: 'Invalid event' },
    });
    expect(await t.runEvents(run)).toEqual([]);
  });

  it('accepts a message of exactly 4000 characters, counting its UTF-8 bytes', async () => {
    const { token, run } = await started();
    expect(
      await t.events(token, run, { events: [event(1, 'é'.repeat(4000))] }),
    ).toEqual({ status: 200, body: { cursor: 1 } });
    expect((await t.run(run))?.recordedBytes).toBe(8000);
  });

  it('refuses a batch over 128 events or 400 KB', async () => {
    const { token, run } = await started();
    const many = Array.from({ length: 129 }, (_, i) => event(i + 1));
    expect(await t.events(token, run, { events: many })).toEqual({
      status: 413,
      body: { error: 'Batch too large', limit: 'events' },
    });
    expect(
      (await t.events(token, run, { events: many.slice(0, 128) })).status,
    ).toBe(200);
    const big = Array.from({ length: 103 }, (_, i) =>
      event(129 + i, 'x'.repeat(4000)),
    );
    expect(await t.events(token, run, { events: big })).toEqual({
      status: 413,
      body: { error: 'Batch too large', limit: 'bytes' },
    });
  });

  it('answers 404 for a run that is not its own and 409 for an ended run, before the body checks', async () => {
    const { token, run } = await started();
    const other = await t.runner('other');
    for (const [runner, id] of [
      [other.token, run],
      [token, 9_999],
    ] as const) {
      expect(await t.events(runner, id, { events: 'bad' })).toEqual({
        status: 404,
        body: { error: 'Run not found' },
      });
    }
    const invalidPath = await t.cli.post(
      '/api/cli/runner/runs/abc/events',
      { events: [] },
      bearer(token),
    );
    expect(invalidPath.status).toBe(404);
    await t.complete(token, run, { outcome: 'succeeded', exitCode: 0 });
    expect(
      await t.events(token, run, {
        events: Array.from({ length: 129 }, (_, i) => event(i + 1)),
      }),
    ).toEqual({ status: 409, body: { error: 'This run has ended' } });
  });

  it('stops recording at 5 MB with a notice, then accepts events without storing them', async () => {
    const { token, run } = await started();
    await t.events(token, run, { events: [event(1)] });
    await t.h.db
      .update(jobRun)
      .set({ recordedBytes: 5_242_880 - 10 })
      .where(eq(jobRun.id, run));
    expect(
      await t.events(token, run, {
        events: [event(2, 'x'.repeat(10)), event(3, 'y'), event(4, 'z')],
      }),
    ).toEqual({ status: 200, body: { cursor: 4 } });
    const stored = await t.runEvents(run);
    expect(
      stored.map(({ sequence, kind, message }) => [sequence, kind, message]),
    ).toEqual([
      [1, 'text', 'line 1'],
      [2, 'text', 'x'.repeat(10)],
      [3, 'notice', STOPPED],
    ]);
    expect(await t.run(run)).toMatchObject({
      recordedBytes: 5_242_880 + STOPPED.length,
      recordingStopped: true,
    });
    expect(
      await t.events(token, run, {
        events: [event(1, 'changed'), event(9, 'far')],
      }),
    ).toEqual({ status: 200, body: { cursor: 9 } });
    expect(await t.events(token, run, { events: [] })).toEqual({
      status: 200,
      body: { cursor: 3 },
    });
    expect(await t.runEvents(run)).toHaveLength(3);
  });
});
