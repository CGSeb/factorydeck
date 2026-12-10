import { describe, expect, it } from 'vitest';
import {
  RUN,
  completeKey,
  completed,
  jobTest,
  messages,
  pass,
  passUntil,
  routesOf,
  stop,
  text,
  until,
} from './test/job-fixtures.ts';
import {
  HIT,
  LABEL,
  MINUTE,
  PAUSE,
  RESET,
  calls,
  finished,
  limit,
  nextClaim,
  outcome,
  paused,
  pauses,
  printed,
  rejectedAt,
  resumeTime,
  session,
  startJob,
} from './test/pause-fixtures.ts';
import { BEAT } from './test/runner-fixtures.ts';

const t = jobTest();
const hanging = [
  session('session-1'),
  limit('rejected', RESET),
  'wait_for never',
];

describe('factorydeck runner start: a run that does not pause', () => {
  it.each([
    ['a warning', [session('s'), limit('allowed_warning', RESET), 'exit 1']],
    [
      'a rejection lifted by an allowed event',
      [
        session('s'),
        limit('rejected', RESET),
        limit('allowed', undefined),
        'exit 1',
      ],
    ],
    ['no resetsAt', [session('s'), limit('rejected', undefined), 'exit 1']],
    ['no session id', [limit('rejected', RESET), 'exit 1']],
    [
      'a reset more than 8 days ahead',
      [session('s'), limit('rejected', RESET + 9 * 24 * 60 * MINUTE), 'exit 1'],
    ],
  ])('completes as before after %s', async (_name, body) => {
    await startJob(t, [body.join('\n')]);
    expect(((await completed(t)) as { exitCode: number }).exitCode).toBe(1);
    expect(pauses(t)).toEqual([]);
    expect(await calls(t)).toHaveLength(1);
  });

  it('completes an agent that exited 0 after a rejection', async () => {
    await startJob(t, [
      [session('s'), limit('rejected', RESET), text('Done'), 'exit 0'].join(
        '\n',
      ),
    ]);
    expect(await outcome(t)).toBe('succeeded');
    expect(pauses(t)).toEqual([]);
  });

  it('lets a cancel before the agent ended win over the pause, and keeps skipping the agent', async () => {
    await startJob(t, [hanging.join('\n')]);
    await passUntil(t, 1000, () => expect(messages(t)).toEqual([HIT]));
    t.cancel = [RUN.id];
    await pass(t, 30_000);
    expect(await outcome(t)).toBe('cancelled');
    expect(pauses(t)).toEqual([]);
    expect(await nextClaim(t)).toEqual(['claude-code']);
  });

  it('lets a drop before the agent ended win over the pause', async () => {
    await startJob(t, [hanging.join('\n'), finished]);
    await passUntil(t, 1000, () => expect(messages(t)).toEqual([HIT]));
    const before = routesOf(t, BEAT).length;
    t.drop = [RUN.id];
    await passUntil(t, 30_000, () =>
      expect(
        routesOf(t, BEAT)
          .slice(before)
          .some((beat) => (beat.body as { runs: number[] }).runs.length === 0),
      ).toBe(true),
    );
    await stop(t);
    expect(routesOf(t, completeKey())).toEqual([]);
    expect(pauses(t)).toEqual([]);
    expect(printed(t)).toEqual([`${LABEL}: started`]);
    expect(await calls(t)).toHaveLength(1);
  });

  it('lets a stop of the runner before the agent ended win over the pause', async () => {
    await startJob(t, [hanging.join('\n'), finished]);
    await passUntil(t, 1000, () => expect(messages(t)).toEqual([HIT]));
    await stop(t);
    expect(await completed(t)).toMatchObject({
      outcome: 'failed',
      failure: 'The runner was stopped',
    });
    expect(pauses(t)).toEqual([]);
    expect(printed(t).at(-1)).toBe(`${LABEL}: failed: The runner was stopped`);
    expect(await calls(t)).toHaveLength(1);
  });
});

describe('factorydeck runner start: during a pause', () => {
  it('pauses an agent stopped as idle after a rejection, with no idle limit during the pause', async () => {
    await startJob(t, [hanging.join('\n'), finished]);
    await passUntil(t, 1000, () => expect(messages(t)).toEqual([HIT]));
    t.clock.advance(30 * MINUTE);
    await paused(t);
    t.clock.advance(31 * MINUTE);
    await pass(t, MINUTE);
    expect(printed(t)).not.toContain(`${LABEL}: idle`);
    resumeTime(t);
    expect(await outcome(t)).toBe('succeeded');
  });

  it('completes a run cancelled during its pause without resuming it', async () => {
    await startJob(t, [rejectedAt(RESET), finished]);
    await paused(t);
    t.cancel = [RUN.id];
    await pass(t, 30_000);
    expect(await completed(t)).toEqual({
      outcome: 'cancelled',
      exitCode: null,
      result: 'Usage limit reached',
      failure: null,
      sessionId: 'session-1',
    });
    expect(await calls(t)).toHaveLength(1);
    expect(printed(t).at(-1)).toBe(`${LABEL}: cancelled`);
  });

  it('drops a run dropped during its pause', async () => {
    await startJob(t, [rejectedAt(RESET), finished]);
    await paused(t);
    const before = routesOf(t, BEAT).length;
    t.drop = [RUN.id];
    await passUntil(t, 30_000, () =>
      expect(
        routesOf(t, BEAT)
          .slice(before)
          .some((beat) => (beat.body as { runs: number[] }).runs.length === 0),
      ).toBe(true),
    );
    await stop(t);
    expect(routesOf(t, completeKey())).toEqual([]);
    expect(await calls(t)).toHaveLength(1);
  });

  it('completes a paused run failed when the runner stops', async () => {
    await startJob(t, [rejectedAt(RESET), finished]);
    await paused(t);
    const ran = await stop(t);
    expect(ran.code).toBe(0);
    expect(ran.stdout.slice(-2)).toEqual([
      `${LABEL}: failed: The runner was stopped`,
      'Runner stopped.',
    ]);
    expect(await completed(t)).toMatchObject({
      outcome: 'failed',
      failure: 'The runner was stopped',
    });
    expect(await calls(t)).toHaveLength(1);
  });

  it('retries the pause request on a server error and ignores a 404', async () => {
    await startJob(t, [rejectedAt(RESET), finished]);
    const answers = [503, 404, 404];
    t.server.route(PAUSE, () => ({ status: answers.shift() ?? 200 }));
    await paused(t);
    await passUntil(t, 5000, () => expect(pauses(t)).toHaveLength(2));
    resumeTime(t);
    expect(await outcome(t)).toBe('succeeded');
    expect(pauses(t)).toEqual([
      { until: '2026-01-02T05:00:30.000Z' },
      { until: '2026-01-02T05:00:30.000Z' },
      { until: null },
    ]);
  });

  it('sends a pause time still retried at the resume before its null', async () => {
    await startJob(t, [
      rejectedAt(RESET),
      `${text('Resumed')}\nwait_for never`,
    ]);
    const answers = [503, 503];
    t.server.route(PAUSE, () => ({ status: answers.shift() ?? 200 }));
    await paused(t);
    await until(() => expect(pauses(t)).toHaveLength(1));
    resumeTime(t);
    await passUntil(t, [5000, 10_000], () => expect(pauses(t)).toHaveLength(4));
    expect(pauses(t)).toEqual([
      { until: '2026-01-02T05:00:30.000Z' },
      { until: '2026-01-02T05:00:30.000Z' },
      { until: '2026-01-02T05:00:30.000Z' },
      { until: null },
    ]);
    await stop(t);
  });
});
