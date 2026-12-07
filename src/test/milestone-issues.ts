import type { Database } from '../db/client.ts';
import {
  apiCall,
  gitHostIssue,
  gitHostMilestone,
  gitHostProject,
  gitHostRequest,
  session,
  subAgent,
} from '../db/schema.ts';
import { testRemote } from './postgres.ts';

export const APP = '/work/app';
export const LIB = '/work/lib';
const DAY = 24 * 60 * 60 * 1000;
const ago = (days: number): Date => new Date(Date.now() - days * DAY);

function milestone(
  root: string,
  id: number,
  [title, state, dueOn]: [string, 'open' | 'closed', string?],
) {
  return { remote: testRemote(root), id, title, state, dueOn: dueOn ?? null };
}

function issue(
  root: string,
  number: number,
  milestoneId: number | null,
  extra: { bug?: boolean; reopened?: boolean } = {},
) {
  return {
    remote: testRemote(root),
    ref: String(number),
    number,
    title: `Issue ${String(number)}`,
    state: 'open',
    labels: extra.bug === true ? [{ name: 'bug', color: null }] : [],
    url: `https://git.example/issues/${String(number)}`,
    createdAt: ago(60),
    updatedAt: ago(10),
    milestone: milestoneId,
    reopened: extra.reopened === true,
    stateEvents:
      extra.reopened === true
        ? [
            { state: 'closed' as const, at: ago(20).toISOString() },
            { state: 'reopened' as const, at: ago(15).toISOString() },
          ]
        : [],
  };
}

function call(sessionId: string, subAgentId: string, key: string) {
  return {
    sourcePath: `/logs/${sessionId}.jsonl`,
    requestKey: key,
    sessionId,
    subAgentId,
    at: ago(1),
    model: 'claude-sonnet-4-5',
    inputTokens: 100_000,
    cacheWriteTokens: 0,
    cacheReadTokens: 0,
    outputTokens: 0,
  };
}

async function seedCalls(db: Database): Promise<void> {
  await db.insert(session).values([
    { id: 's1', project: APP, title: 'Build', lastAt: ago(1) },
    { id: 's2', project: LIB, title: 'Lib', lastAt: ago(1) },
  ]);
  await db.insert(subAgent).values([
    {
      sessionId: 's1',
      id: 'a1',
      agentType: 'builder',
      description: 'Build #1',
      firstAt: ago(1),
    },
    {
      sessionId: 's1',
      id: 'a2',
      agentType: 'builder',
      description: 'Build #77',
      firstAt: ago(1),
    },
  ]);
  await db
    .insert(apiCall)
    .values([call('s1', 'a1', 'req_1'), call('s1', 'a2', 'req_2')]);
}

export async function seedMilestoneIssues(db: Database): Promise<void> {
  await seedCalls(db);
  await db.insert(gitHostProject).values(
    [APP, LIB].map((root) => ({
      remote: testRemote(root),
      gitHost: 'github',
      syncedFrom: ago(1),
      autoMerge: true,
      bugLabel: 'bug',
      milestonesRead: true,
    })),
  );
  await db
    .insert(gitHostMilestone)
    .values([
      milestone(APP, 1, ['2.1', 'open', '2026-12-20']),
      milestone(APP, 2, ['2.0', 'closed', '2026-11-01']),
      milestone(APP, 3, ['2.10', 'open']),
      milestone(APP, 4, ['Backlog', 'open']),
      milestone(APP, 5, ['none', 'open']),
      milestone(APP, 6, ['1.0', 'closed', '2026-06-01']),
      milestone(LIB, 1, ['2.1', 'closed', '2026-12-01']),
      milestone(LIB, 2, ['3.0', 'open', '2027-01-15']),
      milestone(LIB, 7, ['2.9', 'open']),
      milestone(LIB, 8, ['1.0', 'closed', '2026-05-01']),
      milestone(LIB, 9, ['Old', 'closed']),
    ]);
  await db
    .insert(gitHostIssue)
    .values([
      issue(APP, 1, 1),
      issue(APP, 2, 1, { bug: true, reopened: true }),
      issue(APP, 3, 2),
      issue(APP, 4, null),
      issue(APP, 5, 99),
      issue(APP, 6, 5),
      issue(LIB, 1, 1),
      issue(LIB, 2, 2, { bug: true }),
    ]);
  await db.insert(gitHostRequest).values({
    remote: testRemote(APP),
    number: 101,
    title: 'Request 101',
    state: 'merged',
    draft: false,
    headBranch: 'feat/1',
    url: 'https://git.example/pull/101',
    createdAt: ago(3),
    mergedAt: ago(1),
    updatedAt: ago(1),
    closes: ['1'],
    checks: 'passing',
  });
}
