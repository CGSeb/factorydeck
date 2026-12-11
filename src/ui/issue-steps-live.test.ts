import { describe, expect, it } from 'vitest';
import type { FeatureDetail, FeatureThread } from '../features/types.ts';
import type { SessionState } from '../sessions/types.ts';
import { issueSteps } from './issue-page.ts';

const COUNTS = { input: 10, cacheWrite: 20, cacheRead: 30, output: 40 };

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
    description: null,
    firstAt: new Date(2026, 10, day, 10).toISOString(),
    lastAt: new Date(2026, 10, day, 11).toISOString(),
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
  apiCalls: 1,
  tokens: 100,
  tokenCounts: COUNTS,
  costUsd: 0.5,
};

describe('issueSteps live and share', () => {
  it('marks the latest step with a thread of a working session as live', () => {
    const threads = [
      thread('builder', 18, { sessionId: 'live' }),
      thread('reviewer', 19, { sessionId: 'done' }),
      thread('builder', 20, { sessionId: 'live' }),
      thread('shipper', 21, { sessionId: 'idle' }),
    ];
    const sessions = (states: Record<string, SessionState>) =>
      Object.entries(states).map(([id, state]) => ({
        id,
        title: id,
        state,
        lastAt: null,
        tokens: 0,
        tokenCounts: COUNTS,
        costUsd: null,
      }));
    const steps = issueSteps({
      ...feature(threads, orchestration),
      sessions: sessions({
        live: 'working',
        done: 'waiting',
        idle: 'inactive',
      }),
    });
    expect(steps.map((step) => step.live ?? false)).toEqual([
      false,
      false,
      true,
      false,
      false,
    ]);
    expect(steps.map((step) => step.share ?? false)).toEqual([
      false,
      false,
      false,
      false,
      true,
    ]);
    const idle = issueSteps({
      ...feature(threads),
      sessions: sessions({
        live: 'inactive',
        done: 'waiting',
        idle: 'inactive',
      }),
    });
    expect(idle.some((step) => step.live === true)).toBe(false);
  });
});
