import { describe, expect, it } from 'vitest';
import { RUN, completed, jobTest } from './test/job-fixtures.ts';
import {
  LATER,
  MINUTE,
  RESET,
  finished,
  limit,
  nextClaim,
  outcome,
  paused,
  pauses,
  rejectedAt,
  resumeTime,
  session,
  skipped,
  startJob,
} from './test/pause-fixtures.ts';

const t = jobTest();

describe('factorydeck runner start: claims after a usage limit', () => {
  it('skips Claude Code in its claims until the reset, and still claims', async () => {
    await startJob(t, [rejectedAt(RESET), finished], {
      args: ['--slots', '2'],
    });
    await paused(t);
    expect(await nextClaim(t)).toEqual(['claude-code']);
    expect(skipped(t)[0]).toBeUndefined();
    resumeTime(t);
    await completed(t);
    expect(await nextClaim(t)).toBeUndefined();
  });

  it('keeps skipping after a run that did not pause, and starts a job of the skipped agent it is given', async () => {
    const far = RESET + 9 * 24 * 60 * MINUTE;
    await startJob(t, [rejectedAt(far), finished], {
      runs: [RUN, { ...RUN, id: 42 }],
    });
    expect(await outcome(t)).toBe('failed');
    expect(await outcome(t, 42)).toBe('succeeded');
    expect(skipped(t)[1]).toEqual(['claude-code']);
    expect(pauses(t)).toEqual([]);
    t.clock.advance(far + 30_000 - t.clock.time);
    expect(await nextClaim(t)).toBeUndefined();
  });

  it('blocks no claim on a per-model limit, yet pauses the run', async () => {
    await startJob(
      t,
      [rejectedAt(RESET, 'session-1', 'seven_day_opus'), finished],
      { args: ['--slots', '2'] },
    );
    await paused(t);
    await nextClaim(t);
    expect(skipped(t).every((skip) => skip === undefined)).toBe(true);
  });

  it('keeps the latest reset of several rejections, whatever allowed event follows', async () => {
    await startJob(t, [
      [
        session('session-1'),
        limit('rejected', LATER, 'seven_day'),
        limit('rejected', RESET, 'five_hour'),
        limit('allowed', undefined, 'five_hour'),
        limit('allowed', undefined, 'seven_day'),
        'exit 3',
      ].join('\n'),
    ]);
    expect(((await completed(t)) as { exitCode: number }).exitCode).toBe(3);
    resumeTime(t);
    expect(await nextClaim(t)).toEqual(['claude-code']);
    resumeTime(t, LATER);
    expect(await nextClaim(t)).toBeUndefined();
  });
});
