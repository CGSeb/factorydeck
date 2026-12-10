import { describe, expect, it } from 'vitest';
import { type AgentStream, adapterFor, agentArgs } from './runner/adapters.ts';
import { ClaudeStream } from './runner/claude-stream.ts';
import { CodexStream } from './runner/codex-stream.ts';
import { minuteTime, resetMs } from './runner/rate-limits.ts';
import {
  type Runner,
  blockClaims,
  blockedAgents,
} from './runner/runner-state.ts';
import {
  LONGEST_PAUSE_MS,
  type ProcessEnd,
  pauseOf,
  pausedNotice,
  pausedText,
} from './runner/usage-pause.ts';
import { codexPlaces } from './test/codex-fixtures.ts';

const RESET = Date.UTC(2026, 0, 2, 8, 0, 0);
const NOW = Date.UTC(2026, 0, 2, 3, 4, 5);

function limit(
  status: string,
  type: string | undefined,
  resetsAt?: unknown,
): object {
  return {
    type: 'rate_limit_event',
    rate_limit_info: {
      status,
      ...(type === undefined ? {} : { rateLimitType: type }),
      ...(resetsAt === undefined ? {} : { resetsAt }),
    },
  };
}

function claude(...records: object[]): ClaudeStream {
  const stream = new ClaudeStream(codexPlaces);
  for (const record of records) stream.eventsOf(JSON.stringify(record));
  return stream;
}

const END: ProcessEnd = {
  failed: true,
  canResume: true,
  limitResetsAt: RESET,
  sessionId: 'session-1',
  endedAt: NOW,
  waitedFor: undefined,
};

describe('the reset time of a rate limit', () => {
  it('reads seconds, or milliseconds above 100,000,000,000', () => {
    expect(resetMs(RESET / 1000)).toBe(RESET);
    expect(resetMs(RESET)).toBe(RESET);
    expect(resetMs(99_999_999_999)).toBe(99_999_999_999_000);
  });

  it('is none for a value that is not a finite number or not a time', () => {
    expect(resetMs('1767340800')).toBeUndefined();
    expect(resetMs(Number.NaN)).toBeUndefined();
    expect(resetMs(Number.POSITIVE_INFINITY)).toBeUndefined();
    expect(resetMs(1e20)).toBeUndefined();
    expect(resetMs(null)).toBeUndefined();
  });

  it('is shown cut to the minute', () => {
    expect(minuteTime(Date.UTC(2026, 0, 2, 8, 0, 59))).toBe(
      '2026-01-02 08:00 UTC',
    );
  });
});

describe('the usage limit a Claude Code process stopped on', () => {
  it('is the resetsAt of a rejection that no later allowed event of its type lifted', () => {
    expect(
      claude(limit('rejected', 'five_hour', RESET / 1000)).limitResetsAt,
    ).toBe(RESET);
    expect(
      claude(
        limit('rejected', 'five_hour', RESET / 1000),
        limit('allowed', 'five_hour'),
      ).limitResetsAt,
    ).toBeNull();
    expect(
      claude(
        limit('rejected', 'five_hour', RESET / 1000),
        limit('allowed_warning', 'five_hour'),
      ).limitResetsAt,
    ).toBeNull();
  });

  it('keeps the latest resetsAt of a type rejected again without one or with an earlier one', () => {
    expect(
      claude(
        limit('rejected', 'five_hour', RESET),
        limit('rejected', 'five_hour'),
      ).limitResetsAt,
    ).toBe(RESET);
    expect(
      claude(
        limit('rejected', 'five_hour', RESET + 1000),
        limit('rejected', 'five_hour', RESET),
      ).limitResetsAt,
    ).toBe(RESET + 1000);
    expect(
      claude(
        limit('rejected', 'five_hour', RESET),
        limit('rejected', 'five_hour'),
        limit('allowed', 'five_hour'),
      ).limitResetsAt,
    ).toBeNull();
  });

  it('stays when the allowed event is of another type', () => {
    expect(
      claude(
        limit('rejected', 'seven_day_opus', RESET),
        limit('allowed', 'five_hour'),
      ).limitResetsAt,
    ).toBe(RESET);
  });

  it('counts every type, an unknown one or none, and takes the latest resetsAt', () => {
    expect(claude(limit('rejected', 'other', RESET)).limitResetsAt).toBe(RESET);
    expect(claude(limit('rejected', undefined, RESET)).limitResetsAt).toBe(
      RESET,
    );
    expect(
      claude(
        limit('rejected', 'seven_day', RESET + 1000),
        limit('rejected', 'five_hour', RESET),
        limit('rejected', 'seven_day_opus'),
      ).limitResetsAt,
    ).toBe(RESET + 1000);
  });

  it('is none without a resetsAt, and for a warning alone', () => {
    expect(claude(limit('rejected', 'five_hour')).limitResetsAt).toBeNull();
    expect(
      claude(limit('rejected', 'five_hour', 'soon')).limitResetsAt,
    ).toBeNull();
    expect(
      claude(limit('allowed_warning', 'five_hour', RESET)).limitResetsAt,
    ).toBeNull();
    expect(claude().limitResetsAt).toBeNull();
  });

  it('is never given by Codex', () => {
    const stream: AgentStream = new CodexStream(codexPlaces);
    stream.eventsOf(JSON.stringify(limit('rejected', 'five_hour', RESET)));
    expect(stream.limitResetsAt).toBeUndefined();
    expect(stream.claimsBlockedUntil).toBeUndefined();
    expect(adapterFor('codex')?.resumeArgs).toBeUndefined();
  });
});

describe('the time a Claude Code process blocks claims until', () => {
  it('is the latest resetsAt of a five_hour or seven_day rejection', () => {
    expect(
      claude(
        limit('rejected', 'seven_day', RESET + 1000),
        limit('rejected', 'five_hour', RESET),
      ).claimsBlockedUntil,
    ).toBe(RESET + 1000);
  });

  it('is not lifted by a later allowed event', () => {
    expect(
      claude(
        limit('rejected', 'five_hour', RESET),
        limit('allowed', 'five_hour'),
      ).claimsBlockedUntil,
    ).toBe(RESET);
  });

  it('is none for another type, no type, or no resetsAt', () => {
    expect(
      claude(
        limit('rejected', 'seven_day_opus', RESET),
        limit('rejected', undefined, RESET),
        limit('rejected', 'five_hour'),
        limit('allowed_warning', 'seven_day', RESET),
      ).claimsBlockedUntil,
    ).toBeNull();
  });
});

describe('whether a process that ended pauses its run', () => {
  it('pauses until resetsAt + 30 seconds with the session to resume', () => {
    expect(pauseOf(END)).toEqual({
      resetsAt: RESET,
      resumeAt: RESET + 30_000,
      sessionId: 'session-1',
    });
  });

  it.each([
    ['the process did not fail', { failed: false }],
    ['the adapter cannot resume', { canResume: false }],
    ['no resetsAt', { limitResetsAt: null }],
    ['an adapter that says no limit', { limitResetsAt: undefined }],
    ['no session id', { sessionId: null }],
    [
      'resetsAt more than 8 days ahead',
      { endedAt: RESET - LONGEST_PAUSE_MS - 1 },
    ],
    ['a reset not later than the one waited for', { waitedFor: RESET }],
    ['a reset earlier than the one waited for', { waitedFor: RESET + 1 }],
  ])('does not pause with %s', (_name, change) => {
    expect(pauseOf({ ...END, ...change })).toBeUndefined();
  });

  it('pauses with resetsAt exactly 8 days ahead, or later than the one waited for', () => {
    expect(
      pauseOf({ ...END, endedAt: RESET - LONGEST_PAUSE_MS }),
    ).toBeDefined();
    expect(pauseOf({ ...END, waitedFor: RESET - 1 })).toBeDefined();
  });

  it('pauses with a resetsAt already past', () => {
    expect(pauseOf({ ...END, endedAt: RESET + 60_000 })?.resumeAt).toBe(
      RESET + 30_000,
    );
  });

  it('shows the resume time cut to the minute', () => {
    expect(pausedNotice(RESET + 30_000)).toBe(
      'Paused until 2026-01-02 08:00 UTC',
    );
    expect(pausedText(RESET + 30_000)).toBe(
      'paused until 2026-01-02 08:00 UTC',
    );
  });
});

describe('the agents a runner skips in its claims', () => {
  function runner(now: number): Runner {
    return {
      blocked: new Map(),
      context: { now: () => now },
    } as unknown as Runner;
  }

  it('extends with a later reset, never shortens with an earlier one, and ends at the time', () => {
    const blocking = runner(NOW);
    blockClaims(blocking, 'claude-code', NOW + 1000);
    blockClaims(blocking, 'claude-code', NOW + 5000);
    blockClaims(blocking, 'claude-code', NOW + 2000);
    blockClaims(blocking, 'codex', NOW + 1000);
    expect(blockedAgents(blocking)).toEqual(['claude-code', 'codex']);
    expect(blocking.blocked.get('claude-code')).toBe(NOW + 5000);
    const later = { ...blocking, context: { now: () => NOW + 5000 } };
    expect(blockedAgents(later as Runner)).toEqual([]);
    expect(
      blockedAgents({ ...later, context: { now: () => NOW + 4999 } } as Runner),
    ).toEqual(['claude-code']);
  });
});

describe('the command of a resumed Claude Code', () => {
  it('adds --resume and the session after the model and effort', () => {
    const adapter = adapterFor('claude-code');
    if (adapter === undefined) throw new Error('no adapter');
    expect(
      agentArgs(adapter, { model: 'opus', effort: 'high' }, 'session-1').slice(
        -6,
      ),
    ).toEqual(['--model', 'opus', '--effort', 'high', '--resume', 'session-1']);
    expect(agentArgs(adapter, { model: null, effort: null })).not.toContain(
      '--resume',
    );
  });
});
