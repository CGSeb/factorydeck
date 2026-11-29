import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Database } from '../db/client.ts';
import {
  apiCall,
  closingLine,
  project,
  session,
  subAgent,
} from '../db/schema.ts';
import { listFeatures } from '../features/query.ts';
import { listSessions, sessionDetail } from '../sessions/query.ts';
import { createTestDatabase } from '../test/postgres.ts';
import {
  DEFAULT_CONFIG,
  DEFAULT_RULES,
  parseWorkflowConfig,
  rulesFor,
  workItemOf,
} from './config.ts';
import { DEFAULT_WORK_ITEM_RULES } from './default-work-items.ts';
import { withProjectRules, workItemRuleStore } from './project-rules.ts';

const AT = new Date('2026-03-12T10:00:00Z');
const LATER = new Date('2026-03-12T11:00:00Z');
const state = { inactiveAfterMinutes: 30, now: LATER };
const allTime = { period: 'all' as const, timeZone: 'UTC', now: LATER };

let db: Database;
let close: () => Promise<void>;
let request = 0;

function call(sessionId: string, subAgentId: string | null = null) {
  request += 1;
  return {
    sourcePath: `/logs/${sessionId}.jsonl`,
    requestKey: `req_${String(request)}`,
    sessionId,
    subAgentId,
    at: AT,
    model: 'claude-sonnet-9',
    inputTokens: 10,
    cacheWriteTokens: 0,
    cacheReadTokens: 0,
    outputTokens: 0,
  };
}

async function projectId(slug: string): Promise<number> {
  const rows = await db.select().from(project);
  const row = rows.find((candidate) => candidate.slug === slug);
  if (row === undefined) throw new Error(`No project ${slug}`);
  return row.id;
}

async function workItems(slug: string): Promise<Record<string, unknown>> {
  const config = await withProjectRules(db, DEFAULT_CONFIG);
  const list = await listSessions(
    db,
    { ...allTime, project: slug, limit: 50 },
    state,
    config,
  );
  return Object.fromEntries(list.sessions.map((row) => [row.id, row.workItem]));
}

async function featureNumbers(slug: string): Promise<number[]> {
  const config = await withProjectRules(db, DEFAULT_CONFIG);
  const list = await listFeatures(db, { ...allTime, project: slug }, config);
  return list.rows.map((row) => row.number).sort((a, b) => a - b);
}

beforeAll(async () => {
  ({ db, close } = await createTestDatabase());
  await db.insert(session).values([
    {
      id: 'app-1',
      project: '/work/app',
      title: 'Export #12',
      gitBranch: 'feat/52-export',
      firstAt: AT,
      lastAt: AT,
    },
    {
      id: 'app-2',
      project: '/work/app',
      title: 'Spec work',
      gitBranch: 'main',
      firstAt: AT,
      lastAt: LATER,
    },
    {
      id: 'lib-1',
      project: '/work/lib',
      title: 'Crash #3',
      gitBranch: 'fix/7-crash',
      firstAt: AT,
      lastAt: AT,
    },
  ]);
  await db.insert(subAgent).values({
    sessionId: 'app-1',
    id: 'build',
    agentType: 'general-purpose',
    description: 'Build #12 export',
    firstAt: AT,
  });
  await db.insert(closingLine).values({
    sourcePath: '/logs/app-2.jsonl',
    recordUuid: 'line_1',
    sessionId: 'app-2',
    at: LATER,
    position: 1,
    line: 'Work item: #88 (spec-writer)',
  });
  await db
    .insert(apiCall)
    .values([
      call('app-1'),
      call('app-1', 'build'),
      call('app-2'),
      call('lib-1'),
    ]);
});

afterAll(async () => {
  await close();
});

describe('work item rules of a project', () => {
  it('give a project with no work item row no work item rule, never the defaults', async () => {
    const store = workItemRuleStore(db);
    expect(await store.rules(await projectId('/work/app'))).toEqual([]);
    expect(await workItems('/work/app')).toEqual({
      'app-1': null,
      'app-2': null,
    });
  });

  it('follow the defaults once stored, markers included', async () => {
    const store = workItemRuleStore(db);
    await store.replace(await projectId('/work/app'), DEFAULT_WORK_ITEM_RULES);
    expect(await store.rules(await projectId('/work/app'))).toEqual(
      DEFAULT_WORK_ITEM_RULES,
    );
    expect(await workItems('/work/app')).toEqual({ 'app-1': 12, 'app-2': 88 });
    expect(await featureNumbers('/work/app')).toEqual([12, 88]);
  });

  it('move stored threads at once when a branch rule is saved, without re-ingesting', async () => {
    await workItemRuleStore(db).replace(await projectId('/work/app'), [
      { from: 'branch', pattern: '^[a-z]+/(\\d+)-' },
      { from: 'description', pattern: '#(\\d+)' },
    ]);
    expect(await workItems('/work/app')).toEqual({
      'app-1': 52,
      'app-2': null,
    });
    expect(await featureNumbers('/work/app')).toEqual([12, 52]);
    const detail = await sessionDetail(
      db,
      'app-1',
      state,
      await withProjectRules(db, DEFAULT_CONFIG),
    );
    expect(detail?.workItem).toBe(52);
    expect(detail?.subAgents.map((agent) => agent.workItem)).toEqual([12]);
  });

  it('read markers whatever the marker rule position, and none without one', async () => {
    const id = await projectId('/work/app');
    await workItemRuleStore(db).replace(id, [
      { from: 'title', pattern: 'nothing (\\d+)' },
      { from: 'marker', pattern: '^Work item: #(\\d+)' },
    ]);
    expect(await workItems('/work/app')).toEqual({
      'app-1': null,
      'app-2': 88,
    });
    await workItemRuleStore(db).replace(id, [
      { from: 'title', pattern: 'nothing (\\d+)' },
    ]);
    expect(await workItems('/work/app')).toEqual({
      'app-1': null,
      'app-2': null,
    });
  });

  it('keep each project to its own rules', async () => {
    await workItemRuleStore(db).replace(await projectId('/work/app'), [
      { from: 'title', pattern: '#(\\d+)' },
    ]);
    await workItemRuleStore(db).replace(await projectId('/work/lib'), [
      { from: 'branch', pattern: '^[a-z]+/(\\d+)-' },
    ]);
    expect(await workItems('/work/app')).toEqual({
      'app-1': 12,
      'app-2': null,
    });
    expect(await workItems('/work/lib')).toEqual({ 'lib-1': 7 });
  });

  it('ignore the work_items keys of factorydeck.yml', async () => {
    const file = parseWorkflowConfig(
      [
        'version: 1',
        'work_items:',
        '  - from: branch',
        "    pattern: '^[a-z]+/(\\d+)-'",
        'projects:',
        '  /work/lib:',
        '    work_items: []',
      ].join('\n'),
      '/configs/factorydeck.yml',
    );
    const config = await withProjectRules(db, file);
    expect(
      rulesFor(config, '/work/lib', '/work/lib').workItems.map(
        (rule) => rule.from,
      ),
    ).toEqual(['branch']);
    expect(
      rulesFor(config, '/work/app', '/work/app').workItems.map(
        (rule) => rule.from,
      ),
    ).toEqual(['title']);
    expect(rulesFor(config, '/elsewhere').workItems).toEqual(
      DEFAULT_RULES.workItems,
    );
  });

  it('give a session of no project the default work item rules', async () => {
    const config = await withProjectRules(db, DEFAULT_CONFIG);
    const rules = rulesFor(config, '/work/elsewhere', 'elsewhere');
    expect(rules.workItems).toEqual(DEFAULT_RULES.workItems);
    expect(workItemOf(rules, { branch: 'feat/9-x', title: 'Fix #4' })).toBe(4);
  });
});
