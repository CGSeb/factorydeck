import { describe, expect, it } from 'vitest';
import { emptyCounts } from '../overview/tokens.ts';
import { emptyAccumulator } from './allocate.ts';
import { allTimeOf } from './all-time.ts';
import { emptyRole } from './shares.ts';

function thread(sessionId: string, lastAt: string) {
  return {
    sessionId,
    sessionTitle: sessionId,
    sessionAgent: 'claude-code',
    threadId: `${sessionId}-a1`,
    role: 'builder',
    description: 'Build #4',
    firstAt: lastAt,
    lastAt,
    tokens: 100,
    tokenCounts: emptyCounts(),
    costUsd: null,
  };
}

const session = { tokens: 100, tokenCounts: emptyCounts(), costUsd: null };

describe('allTimeOf', () => {
  it('counts only the sessions of the issue own threads, so it can be lower than its sessions', () => {
    const issue = emptyAccumulator('/work/app', '4');
    issue.sessions.set('own', session);
    issue.sessions.set('orchestration-only', session);
    issue.orchestration = emptyRole('Orchestration');
    issue.threads.set('own/a1', thread('own', '2026-01-02T10:00:00.000Z'));
    issue.lastAt = '2026-01-02T10:00:00.000Z';
    expect(allTimeOf(issue)).toEqual({
      sessions: 1,
      lastAt: '2026-01-02T10:00:00.000Z',
    });
    expect(allTimeOf(issue).sessions).toBeLessThan(issue.sessions.size);
  });

  it('gives no session and no time to an issue with no thread', () => {
    expect(allTimeOf(undefined)).toEqual({ sessions: 0, lastAt: null });
    expect(allTimeOf(emptyAccumulator('/work/app', '5'))).toEqual({
      sessions: 0,
      lastAt: null,
    });
  });
});
