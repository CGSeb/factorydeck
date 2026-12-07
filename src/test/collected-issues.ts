import type { Database } from '../db/client.ts';
import {
  apiCall,
  gitHostIssue,
  gitHostProject,
  gitHostRequest,
  session,
  subAgent,
} from '../db/schema.ts';
import { testRemote } from './postgres.ts';

export const APP = '/work/app';
export const LIB = '/work/lib';
const DAY = 24 * 60 * 60 * 1000;
const SONNET = 'claude-sonnet-4-5';

let request = 0;

export const ago = (days: number): Date => new Date(Date.now() - days * DAY);

export const BUILD_AT = ago(1);
export const ORCHESTRATION_AT = ago(0.9);

function call(
  sessionId: string,
  subAgentId: string | null,
  at: Date,
  input = 100_000,
) {
  request += 1;
  return {
    sourcePath: `/logs/${sessionId}.jsonl`,
    requestKey: `req_${String(request)}`,
    sessionId,
    subAgentId,
    at,
    model: SONNET,
    inputTokens: input,
    cacheWriteTokens: 0,
    cacheReadTokens: 0,
    outputTokens: 0,
  };
}

function issue(
  root: string,
  number: number,
  state: 'open' | 'closed',
  dates: { closedAt?: Date | null; updatedAt?: Date } = {},
) {
  return {
    remote: testRemote(root),
    ref: String(number),
    number,
    title: `Issue ${String(number)}`,
    state,
    labels: [],
    url: `https://git.example/issues/${String(number)}`,
    createdAt: ago(60),
    closedAt: dates.closedAt ?? null,
    updatedAt: dates.updatedAt ?? ago(60),
  };
}

function merged(number: number, closes: number, mergedAt: Date) {
  return {
    remote: testRemote(APP),
    number,
    title: `Request ${String(number)}`,
    state: 'merged',
    draft: false,
    headBranch: `feat/${String(closes)}`,
    url: `https://git.example/pull/${String(number)}`,
    createdAt: ago(60),
    mergedAt,
    updatedAt: mergedAt,
    closes: [String(closes)],
    checks: 'passing',
  };
}

async function seedCalls(db: Database): Promise<void> {
  await db.insert(session).values([
    { id: 's1', project: APP, title: 'Build', lastAt: ORCHESTRATION_AT },
    { id: 's2', project: APP, title: 'Old build', lastAt: ago(30) },
    { id: 's3', project: LIB, title: 'Lib build', lastAt: ago(1) },
    { id: 's4', project: APP, title: 'Chat', lastAt: ago(1) },
  ]);
  await db.insert(subAgent).values([
    {
      sessionId: 's1',
      id: 'a1',
      agentType: 'builder',
      description: 'Build #8',
      firstAt: ago(1),
    },
    {
      sessionId: 's2',
      id: 'b1',
      agentType: 'builder',
      description: 'Build #9',
      firstAt: ago(30),
    },
    {
      sessionId: 's2',
      id: 'b2',
      agentType: 'builder',
      description: 'Build #8',
      firstAt: ago(30),
    },
    {
      sessionId: 's3',
      id: 'c1',
      agentType: 'builder',
      description: 'Build #6',
      firstAt: ago(1),
    },
  ]);
  await db
    .insert(apiCall)
    .values([
      call('s1', null, ORCHESTRATION_AT),
      call('s1', 'a1', BUILD_AT, 300_000),
      call('s2', 'b1', ago(30)),
      call('s2', 'b2', ago(31)),
      call('s3', 'c1', ago(1)),
      call('s4', null, ago(1), 50_000),
    ]);
}

export async function seedCollectedIssues(db: Database): Promise<void> {
  await seedCalls(db);
  await db.insert(gitHostProject).values([
    {
      remote: testRemote(APP),
      gitHost: 'github',
      syncedFrom: ago(1),
      autoMerge: true,
    },
    { remote: testRemote(LIB), gitHost: 'github', error: 'Bad credentials' },
  ]);
  await db
    .insert(gitHostIssue)
    .values([
      issue(APP, 1, 'open'),
      issue(APP, 2, 'open'),
      issue(APP, 3, 'closed', { closedAt: ago(2), updatedAt: ago(2) }),
      issue(APP, 4, 'closed', { closedAt: ago(20), updatedAt: ago(20) }),
      issue(APP, 5, 'closed', { closedAt: ago(2), updatedAt: ago(2) }),
      issue(APP, 6, 'closed', { closedAt: null, updatedAt: ago(2) }),
      issue(APP, 7, 'closed', { closedAt: ago(20), updatedAt: ago(1) }),
      issue(APP, 8, 'closed', { closedAt: ago(1), updatedAt: ago(1) }),
      issue(APP, 9, 'open'),
      issue(LIB, 5, 'open'),
    ]);
  await db
    .insert(gitHostRequest)
    .values([
      merged(102, 2, ago(20)),
      merged(103, 3, ago(2)),
      merged(104, 4, ago(20)),
      merged(108, 8, ago(1)),
    ]);
}
