import { describe, expect, it } from 'vitest';
import { RESUME_PROMPT } from './runner/usage-pause.ts';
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
  until,
} from './test/job-fixtures.ts';
import {
  HIT,
  LABEL,
  LATER,
  MINUTE,
  PAUSED,
  RESET,
  RESUMED,
  STOPPED,
  calls,
  finished,
  nextBeatRuns,
  outcome,
  paused,
  pauses,
  printed,
  prompts,
  rejectedAt,
  resumeTime,
  session,
  startJob,
} from './test/pause-fixtures.ts';

const t = jobTest();

describe('factorydeck runner start: pausing on a usage limit', () => {
  it('pauses a run Claude Code stopped on a usage limit, then resumes the same session', async () => {
    await startJob(
      t,
      [rejectedAt(RESET), `${session('session-2')}\n${finished}`],
      {
        runs: [{ ...RUN, model: 'opus', effort: 'high' } as typeof RUN],
      },
    );
    await paused(t);
    await passUntil(t, 1000, () =>
      expect(messages(t)).toEqual(['text: Working', HIT, STOPPED, PAUSED]),
    );
    await until(() =>
      expect(pauses(t)).toEqual([{ until: '2026-01-02T05:00:30.000Z' }]),
    );
    expect(await nextBeatRuns(t)).toEqual([RUN.id]);
    expect(t.clock.waiting(MINUTE)).toBe(1);
    expect(routesOf(t, completeKey())).toEqual([]);
    expect(t.context.started).toHaveLength(1);
    resumeTime(t);
    expect(await completed(t)).toEqual({
      outcome: 'succeeded',
      exitCode: 0,
      result: 'Built',
      failure: null,
      sessionId: 'session-1',
    });
    expect(pauses(t)).toEqual([
      { until: '2026-01-02T05:00:30.000Z' },
      { until: null },
    ]);
    expect(printed(t)).toEqual([
      `${LABEL}: started`,
      `${LABEL}: paused until 2026-01-02 05:00 UTC`,
      `${LABEL}: resumed`,
      `${LABEL}: succeeded`,
    ]);
    expect(messages(t)).toEqual([
      'text: Working',
      HIT,
      STOPPED,
      PAUSED,
      RESUMED,
      'text: Done',
      'summary: Finished after 2 turns in 1 s',
    ]);
    const [first, second] = await calls(t);
    expect(first).toContain('--model opus --effort high');
    expect(first).not.toContain('--resume');
    expect(second).toBe(`${first ?? ''} --resume session-1`);
    expect((await prompts(t)).at(-1)).toBe(RESUME_PROMPT);
    expect(t.context.started).toHaveLength(2);
    await stop(t);
  });

  it('resumes within a minute of a clock that jumped past the resume time', async () => {
    await startJob(t, [rejectedAt(RESET), finished]);
    await paused(t);
    await pass(t, MINUTE);
    expect(t.context.stdout).not.toContain(`${LABEL}: resumed`);
    t.clock.time = RESET + 30_000;
    await pass(t, MINUTE);
    expect(await outcome(t)).toBe('succeeded');
    expect(printed(t)).toContain(`${LABEL}: resumed`);
  });

  it('pauses again on a later reset, resuming the session the last process printed', async () => {
    await startJob(t, [
      rejectedAt(RESET),
      rejectedAt(LATER, 'session-2'),
      finished,
    ]);
    await paused(t);
    resumeTime(t);
    await paused(t, '2026-01-02 09:00 UTC');
    resumeTime(t, LATER);
    expect(await completed(t)).toMatchObject({
      outcome: 'succeeded',
      sessionId: 'session-1',
    });
    const all = await calls(t);
    expect(all).toHaveLength(3);
    expect(all[1]).toContain('--resume session-1');
    expect(all[2]).toContain('--resume session-2');
    expect(pauses(t)).toEqual([
      { until: '2026-01-02T05:00:30.000Z' },
      { until: null },
      { until: '2026-01-02T09:00:30.000Z' },
      { until: null },
    ]);
  });

  it('completes the run when a resumed agent is rejected again with a reset that is not later', async () => {
    await startJob(t, [rejectedAt(RESET), rejectedAt(RESET, 'session-2')]);
    await paused(t);
    resumeTime(t);
    expect(await completed(t)).toEqual({
      outcome: 'failed',
      exitCode: 1,
      result: 'Usage limit reached',
      failure: 'Claude Code exited with code 1',
      sessionId: 'session-1',
    });
    expect(printed(t).filter((out) => out.includes('paused'))).toHaveLength(1);
  });
});
