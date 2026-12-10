import { describe, expect, it } from 'vitest';
import type { FeatureDetail, FeatureThread } from '../features/types.ts';
import type { ClosingRequest } from '../git-host/types.ts';
import {
  ORCHESTRATION_DETAIL,
  dateRange,
  issuePullRequest,
  issueSteps,
  issueTotal,
  summaryAssignees,
  threadTitle,
  timeRange,
} from './issue-page.ts';
import { formatDay } from './format.ts';

const COUNTS = { input: 10, cacheWrite: 20, cacheRead: 30, output: 40 };

function local(day: number, hour = 10): string {
  return new Date(2026, 10, day, hour).toISOString();
}

function thread(
  role: string,
  day: number,
  overrides: Partial<FeatureThread> = {},
): FeatureThread {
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
    ...overrides,
  };
}

function feature(
  threads: FeatureThread[],
  orchestration: FeatureDetail['orchestration'] = null,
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
    orchestration,
    sessions: [],
    threads,
    frictions: 0,
    allTime: { sessions: 1, lastAt: null },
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

describe('summaryAssignees', () => {
  const ada = { login: 'ada', name: 'Ada Lovelace' };

  it('gives the assignees of a collected issue, none included', () => {
    expect(summaryAssignees({ ...feature([]), assignees: [ada] })).toEqual([
      ada,
    ]);
    expect(summaryAssignees(feature([]))).toEqual([]);
  });

  it('leaves the row out for an issue not found or not collected', () => {
    expect(
      summaryAssignees({ issue: { status: 'not-found' }, assignees: [] }),
    ).toBeNull();
    expect(
      summaryAssignees({ issue: { status: 'not-collected' }, assignees: [] }),
    ).toBeNull();
  });
});

describe('formatDay and dateRange', () => {
  it('writes a day and its short month', () => {
    expect(formatDay(local(18))).toBe('18 Nov');
    expect(formatDay(new Date(2026, 0, 3).toISOString())).toBe('3 Jan');
  });

  it('writes one date when both ends fall on the same day', () => {
    expect(dateRange(local(18, 9), local(18, 22))).toBe('18 Nov');
  });

  it('writes a range across days', () => {
    expect(dateRange(local(18), local(21))).toBe('18 Nov → 21 Nov');
  });

  it('writes the known end when the other is missing', () => {
    expect(dateRange(local(18), null)).toBe('18 Nov');
    expect(dateRange(null, null)).toBe('—');
  });
});

describe('timeRange', () => {
  it('writes the day once and both times within one day', () => {
    expect(timeRange(local(18, 9), local(18, 22))).toBe(
      '18 Nov, 09:00 → 22:00',
    );
  });

  it('writes one time when both ends are the same minute', () => {
    expect(timeRange(local(18, 9), local(18, 9))).toBe('18 Nov, 09:00');
  });

  it('writes both days and times across days', () => {
    expect(timeRange(local(18, 9), local(21, 14))).toBe(
      '18 Nov, 09:00 → 21 Nov, 14:00',
    );
  });

  it('writes the known end when the other is missing', () => {
    expect(timeRange(local(18, 9), null)).toBe('18 Nov, 09:00');
    expect(timeRange(null, null)).toBe('—');
  });
});

describe('issueSteps', () => {
  it('groups consecutive threads of one role only', () => {
    const steps = issueSteps(
      feature([
        thread('builder', 18),
        thread('reviewer', 19),
        thread('reviewer', 20),
        thread('builder', 21),
      ]),
    );
    expect(steps.map((step) => step.title)).toEqual([
      'builder',
      'reviewer ×2',
      'builder',
    ]);
    expect(steps.map((step) => step.detail)).toEqual([
      'builder · 1 thread · 18 Nov, 10:00 → 11:00',
      'reviewer · 2 threads · 19 Nov, 10:00 → 20 Nov, 11:00',
      'builder · 1 thread · 21 Nov, 10:00 → 11:00',
    ]);
    expect(steps[1]?.counts).toEqual({
      input: 20,
      cacheWrite: 40,
      cacheRead: 60,
      output: 80,
    });
    expect(steps[1]?.costUsd).toBe(2);
    expect(steps[1]?.threads.map((row) => row.title)).toEqual([
      'reviewer on day 19',
      'reviewer on day 20',
    ]);
  });

  it('makes one step of a single thread, linked to its session', () => {
    const steps = issueSteps(feature([thread('builder', 18)]));
    expect(steps).toHaveLength(1);
    expect(steps[0]?.threads).toEqual([
      {
        id: 'session-builder-18:agent-builder-18',
        title: 'builder on day 18',
        href: '/sessions/session-builder-18?project=%2Fhome%2Fdev%2Fexample-app',
        date: '18 Nov, 10:00',
        counts: COUNTS,
        costUsd: 1,
      },
    ]);
  });

  it('adds the orchestration share as a last step without threads', () => {
    const steps = issueSteps(feature([thread('builder', 18)], orchestration));
    expect(steps.at(-1)).toMatchObject({
      title: 'Orchestration',
      detail: ORCHESTRATION_DETAIL,
      counts: COUNTS,
      costUsd: 0.5,
      threads: [],
    });
  });

  it('makes the orchestration step alone when no thread ran', () => {
    const steps = issueSteps(feature([], orchestration));
    expect(steps.map((step) => step.title)).toEqual(['Orchestration']);
  });

  it('makes no step with no thread and no orchestration', () => {
    expect(issueSteps(feature([]))).toEqual([]);
  });

  it('keeps a cost unknown only when every thread has no price', () => {
    const steps = issueSteps(
      feature([
        thread('builder', 18, { costUsd: null }),
        thread('builder', 19, { costUsd: null }),
      ]),
    );
    expect(steps[0]?.costUsd).toBeNull();
  });
});

describe('threadTitle', () => {
  it('uses the session title for a main thread', () => {
    expect(threadTitle(thread('builder', 18, { description: null }))).toBe(
      'Session of builder',
    );
  });

  it('uses the session title for a blank description', () => {
    expect(threadTitle(thread('builder', 18, { description: '   ' }))).toBe(
      'Session of builder',
    );
  });

  it('falls back to the short session id without a title', () => {
    expect(
      threadTitle(
        thread('builder', 18, {
          description: null,
          sessionTitle: '',
          sessionId: '7f3a9c21-0000-4000-8000-000000000001',
        }),
      ),
    ).toBe('7f3a9c21');
  });

  it('names an untitled Codex session by its agent and short id', () => {
    expect(
      threadTitle(
        thread('builder', 18, {
          description: null,
          sessionTitle: '',
          sessionAgent: 'codex',
          sessionId: 'd0d0cafe-0000-4000-8000-000000000004',
        }),
      ),
    ).toBe('Codex session d0d0cafe');
  });
});

describe('issueTotal', () => {
  it('adds the roles and the orchestration share', () => {
    const detail = feature([], orchestration);
    detail.roles = [
      { ...orchestration, role: 'builder', costUsd: null },
      { ...orchestration, role: 'reviewer', costUsd: 2 },
    ];
    expect(issueTotal(detail)).toEqual({
      counts: { input: 30, cacheWrite: 60, cacheRead: 90, output: 120 },
      costUsd: 2.5,
    });
  });
});

describe('issuePullRequest', () => {
  const request = (
    number: number,
    state: ClosingRequest['state'],
    createdAt: string,
  ): ClosingRequest => ({
    number,
    title: `Request ${String(number)}`,
    url: `https://example.test/pull/${String(number)}`,
    state,
    draft: false,
    checks: 'passing',
    createdAt,
  });

  it('prefers the merged request', () => {
    const merged = request(3, 'merged', local(18));
    expect(
      issuePullRequest({
        gitHost: 'github',
        number: 7,
        reference: '7',
        title: 'Example',
        url: 'https://example.test/7',
        state: 'closed',
        labels: [],
        requests: [request(5, 'open', local(20)), merged],
        outcome: { stage: 'merged', report: null, reworked: false },
        milestones: [],
      }),
    ).toBe(merged);
  });

  it('takes the latest request otherwise, and none without detail', () => {
    const latest = request(5, 'open', local(20));
    expect(
      issuePullRequest({
        gitHost: 'github',
        number: 7,
        reference: '7',
        title: 'Example',
        url: 'https://example.test/7',
        state: 'open',
        labels: [],
        requests: [request(4, 'closed', local(18)), latest],
        outcome: { stage: 'in-review', report: null, reworked: false },
        milestones: [],
      }),
    ).toBe(latest);
    expect(issuePullRequest(null)).toBeNull();
  });
});
