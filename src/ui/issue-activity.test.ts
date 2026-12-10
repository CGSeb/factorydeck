import { describe, expect, it } from 'vitest';
import type { FeatureDetail, FeatureThread } from '../features/types.ts';
import { formatDayOfYear } from './format.ts';
import { issueActivity } from './issue-activity.ts';

const COUNTS = { input: 10, cacheWrite: 20, cacheRead: 30, output: 40 };

const PAGE = { kind: 'feature' as const, now: new Date(2026, 10, 30, 12) };

function local(day: number, hour = 10): string {
  return new Date(2026, 10, day, hour).toISOString();
}

function thread(role: string, day: number): FeatureThread {
  return {
    sessionId: `session-${role}-${String(day)}`,
    sessionTitle: `Session of ${role}`,
    sessionAgent: 'claude-code',
    threadId: `agent-${role}-${String(day)}`,
    role,
    description: `${role} on day ${String(day)}`,
    firstAt: local(day),
    lastAt: local(day, 11),
    tokens: 100,
    tokenCounts: COUNTS,
    costUsd: 1,
  };
}

const orchestration = {
  role: 'Orchestration',
  threads: 1,
  apiCalls: 4,
  tokens: 100,
  tokenCounts: COUNTS,
  costUsd: 0.5,
};

function feature(
  threads: FeatureThread[],
  share: FeatureDetail['orchestration'] = null,
): FeatureDetail {
  return {
    project: '/home/dev/example-app',
    projectName: 'example-app',
    number: 7,
    reference: '7',
    issue: { status: 'found', title: 'Example', url: 'https://example.test/7' },
    job: null,
    jobs: [],
    stagePeriods: [],
    kind: 'feature',
    milestone: null,
    assignees: [],
    blockedBy: [],
    ignoredLabels: [],
    fix: null,
    version: null,
    detail: null,
    roles: [],
    orchestration: share,
    sessions: [],
    threads,
    frictions: 0,
    allTime: { sessions: 1, lastAt: null },
  };
}

describe('issueActivity', () => {
  it('writes the date range of the threads and the session count', () => {
    const detail = feature([thread('builder', 18), thread('reviewer', 21)]);
    detail.sessions = [
      {
        id: 'a',
        title: 'A',
        state: 'inactive',
        lastAt: null,
        tokens: 0,
        tokenCounts: COUNTS,
        costUsd: null,
      },
    ];
    expect(issueActivity(detail, PAGE)).toBe('18 Nov → 21 Nov · 1 session');
  });

  it('writes only the session count with an orchestration share alone', () => {
    const detail = feature([], orchestration);
    expect(issueActivity(detail, PAGE)).toBe('0 sessions');
  });

  it('says no session yet for an issue that never had one, even with a share', () => {
    const never = { sessions: 0, lastAt: null };
    expect(issueActivity({ ...feature([]), allTime: never }, PAGE)).toBe(
      'No session yet',
    );
    const shared = { ...feature([], orchestration), allTime: never };
    expect(issueActivity(shared, { ...PAGE, kind: 'bug' })).toBe(
      'No session yet',
    );
  });

  it('gives the sessions of all time and the last day without a call in the period', () => {
    const idle = {
      ...feature([]),
      allTime: { sessions: 3, lastAt: local(18, 12) },
    };
    expect(issueActivity(idle, PAGE)).toBe(
      'No activity in this period · 3 sessions, last on 18 Nov',
    );
    expect(
      issueActivity(
        { ...idle, allTime: { sessions: 1, lastAt: local(18, 12) } },
        { ...PAGE, kind: 'bug' },
      ),
    ).toBe('No activity in this version · 1 session, last on 18 Nov');
  });

  it('adds the year to the last day only outside the current year', () => {
    const idle = {
      ...feature([]),
      allTime: {
        sessions: 2,
        lastAt: new Date(2025, 10, 18, 12).toISOString(),
      },
    };
    expect(issueActivity(idle, PAGE)).toBe(
      'No activity in this period · 2 sessions, last on 18 Nov 2025',
    );
  });
});

describe('formatDayOfYear', () => {
  it('writes the year only when it is not the current one', () => {
    const now = new Date(2026, 0, 1, 0, 30);
    expect(formatDayOfYear(new Date(2026, 0, 1, 0, 5).toISOString(), now)).toBe(
      '1 Jan',
    );
    expect(
      formatDayOfYear(new Date(2025, 11, 31, 23, 55).toISOString(), now),
    ).toBe('31 Dec 2025');
  });
});
