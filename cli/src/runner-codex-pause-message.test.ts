import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  LIMIT_MESSAGE,
  SOON_MESSAGE,
  limits,
  tokenCount,
  windowAt,
} from './test/codex-limit-fixtures.ts';
import {
  EMPTY_LINE,
  HIT,
  WRITTEN,
  failsOn,
  finishes,
  sessionLines,
  startCodex,
  t,
} from './test/codex-pause-fixtures.ts';
import { messages, passUntil } from './test/job-fixtures.ts';
import {
  nextClaim,
  outcome,
  paused,
  pauses,
  RESET,
  resumeTime,
  skipped,
} from './test/pause-fixtures.ts';

describe('factorydeck runner start: pausing a Codex job on the time of its message', () => {
  const zone = process.env['TZ'];
  beforeAll(() => {
    process.env['TZ'] = 'UTC';
  });
  afterAll(() => {
    if (zone === undefined) delete process.env['TZ'];
    else process.env['TZ'] = zone;
  });

  it.each([
    [
      'A',
      [
        tokenCount(WRITTEN, limits(windowAt(RESET))),
        tokenCount(WRITTEN, EMPTY_LINE),
      ],
      '2026-01-02T05:00:30.000Z',
      '05:00',
    ],
    [
      'B',
      [
        tokenCount(WRITTEN, limits(windowAt(RESET, 300, 63))),
        tokenCount(WRITTEN, EMPTY_LINE),
      ],
      '2026-01-02T05:01:30.000Z',
      '05:01',
    ],
    [
      'C',
      [tokenCount(WRITTEN, EMPTY_LINE)],
      '2026-01-02T05:01:30.000Z',
      '05:01',
    ],
  ])(
    'pauses on a usage limit whose last token count has no window, case %s',
    async (_case, lines, until, minute) => {
      await sessionLines('session-1.jsonl', lines);
      await startCodex([failsOn(SOON_MESSAGE), finishes], {
        args: ['--slots', '2'],
      });
      await paused(t, `2026-01-02 ${minute} UTC`);
      await passUntil(t, 1000, () => expect(pauses(t)).toEqual([{ until }]));
      expect(await nextClaim(t)).toEqual(['codex']);
      expect(messages(t)).toContain(
        minute === '05:00'
          ? HIT
          : `notice: Hit the usage rate limit, resets at 2026-01-02 ${minute} UTC`,
      );
      resumeTime(t, Date.parse(until) - 30_000);
      expect(await outcome(t)).toBe('succeeded');
    },
  );

  it('reads a date and a time from the message', async () => {
    await startCodex([
      failsOn(
        'You’ve hit your usage limit. Try again at Jan 3rd, 2026 8:00 AM.',
      ),
      finishes,
    ]);
    await paused(t, '2026-01-03 08:01 UTC');
    await passUntil(t, 1000, () =>
      expect(pauses(t)).toEqual([{ until: '2026-01-03T08:01:30.000Z' }]),
    );
  });

  it('pauses a per-model limit on the time of the message and blocks no claim', async () => {
    await sessionLines('session-1.jsonl', [tokenCount(WRITTEN, EMPTY_LINE)]);
    await startCodex(
      [
        failsOn(
          'You’ve hit your usage limit for GPT-5-Codex. Switch to another model now, or try again at 5:00 AM.',
        ),
        finishes,
      ],
      { args: ['--slots', '2'] },
    );
    await paused(t, '2026-01-02 05:01 UTC');
    await nextClaim(t);
    expect(skipped(t).every((skip) => skip === undefined)).toBe(true);
  });

  it('fails when the time of the message is already past', async () => {
    await startCodex([failsOn(LIMIT_MESSAGE.replace('8:00 AM', '1:00 AM'))]);
    expect(await outcome(t)).toBe('failed');
    expect(pauses(t)).toEqual([]);
  });
});
