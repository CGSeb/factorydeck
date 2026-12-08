import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { Database } from '../db/client.ts';
import { apiCall, project, session, subAgent } from '../db/schema.ts';
import { sessionDetail } from '../sessions/query.ts';
import { createTestDatabase } from '../test/postgres.ts';
import { DEFAULT_CONFIG } from './config.ts';
import { defaultWorkItemRules } from './default-work-items.ts';
import { withProjectRules, workItemRuleStore } from './project-rules.ts';

const AT = new Date('2026-03-12T10:00:00Z');
const state = { inactiveAfterMinutes: 30, now: AT };

let db: Database;
let close: () => Promise<void>;

function call(requestKey: string, subAgentId: string | null) {
  return {
    sourcePath: '/logs/app-1.jsonl',
    requestKey,
    sessionId: 'app-1',
    subAgentId,
    at: AT,
    model: 'claude-sonnet-9',
    inputTokens: 10,
    cacheWriteTokens: 0,
    cacheReadTokens: 0,
    outputTokens: 0,
  };
}

beforeEach(async () => {
  ({ db, close } = await createTestDatabase());
  await db.insert(session).values({
    id: 'app-1',
    project: '/work/app',
    title: 'Export work',
    gitBranch: 'main',
    firstAt: AT,
    lastAt: AT,
  });
  await db.insert(subAgent).values({
    sessionId: 'app-1',
    id: 'worker',
    agentType: 'general-purpose',
    description: 'Worker for ENG-7',
    firstAt: AT,
  });
  await db.insert(apiCall).values([call('r1', null), call('r2', 'worker')]);
});

afterEach(async () => {
  await close();
});

describe('the work items of a Linear project', () => {
  it('count a sub-agent named after a ticket for that ticket', async () => {
    const rows = await db
      .select({ id: project.id, slug: project.slug })
      .from(project);
    const id = rows.find((row) => row.slug === '/work/app')?.id ?? 0;
    await workItemRuleStore(db).replace(id, defaultWorkItemRules('ENG'));
    const detail = await sessionDetail(
      db,
      'app-1',
      state,
      await withProjectRules(db, DEFAULT_CONFIG),
    );
    expect(detail?.subAgents.map((agent) => agent.workItemReference)).toEqual([
      'ENG-7',
    ]);
  });
});
