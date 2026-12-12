import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Database } from '../db/client.ts';
import { apiCall, gitHostProject, subAgent } from '../db/schema.ts';
import { listFeatures } from '../features/query.ts';
import type { FeatureListResponse, FeatureRow } from '../features/types.ts';
import { DEFAULT_CONFIG } from '../roles/config.ts';
import { APP, LIB, seedMilestoneIssues } from '../test/milestone-issues.ts';
import { createTestDatabase } from '../test/postgres.ts';
import {
  signedInAuth,
  unusedGitHost,
  unusedProjects,
  unusedRoles,
  unusedSkills,
  unusedStats,
} from '../test/skill-source.ts';
import { createApp } from './app.ts';

let db: Database;
let close: () => Promise<void>;

const at = new Date(Date.now() - 24 * 60 * 60 * 1000);

function call(
  sessionId: string,
  subAgentId: string | null,
  key: string,
  model = 'claude-sonnet-4-5',
) {
  return {
    sourcePath: `/logs/${sessionId}.jsonl`,
    requestKey: key,
    sessionId,
    subAgentId,
    at,
    model,
    inputTokens: 100_000,
    cacheWriteTokens: 0,
    cacheReadTokens: 0,
    outputTokens: 0,
  };
}

beforeAll(async () => {
  ({ db, close } = await createTestDatabase());
  await seedMilestoneIssues(db);
  await db.insert(subAgent).values([
    {
      sessionId: 's1',
      id: 'a3',
      agentType: 'builder',
      description: 'Build #2',
      firstAt: at,
    },
    {
      sessionId: 's2',
      id: 'b1',
      agentType: 'Explore',
      description: 'Look around',
      firstAt: at,
    },
  ]);
  await db
    .insert(apiCall)
    .values([
      call('s1', 'a3', 'req_3', 'unknown-model'),
      call('s1', null, 'req_4'),
      call('s2', 'b1', 'req_5'),
    ]);
});

afterAll(async () => {
  await close();
});

function server() {
  return createApp({
    checkDatabase: () => Promise.resolve(true),
    uiDir: '/nonexistent/factorydeck-ui',
    overview: {
      load: () => Promise.reject(new Error('Not used')),
      refreshSeconds: 10,
    },
    sessions: {
      list: () => Promise.reject(new Error('Not used')),
      detail: () => Promise.reject(new Error('Not used')),
    },
    skills: unusedSkills,
    roles: unusedRoles,
    features: {
      list: (query) => listFeatures(db, query, DEFAULT_CONFIG),
      detail: () => Promise.reject(new Error('Not used')),
      bugs: () => Promise.reject(new Error('Not used')),
    },
    projects: unusedProjects,
    gitHost: unusedGitHost,
    auth: signedInAuth,
    stats: unusedStats,
  });
}

async function features(query: string) {
  const response = await server().request(
    `/api/features?tz=UTC&period=all&${query}`,
  );
  expect(response.status).toBe(200);
  const body = (await response.json()) as FeatureListResponse;
  if (body.status !== 'ok') throw new Error(body.status);
  return body.list;
}

function keys(rows: readonly FeatureRow[]): string[] {
  return rows.map((row) => `${row.project}#${String(row.number)}`).sort();
}

describe('/api/features?kind=not-bug', () => {
  it('lists the features and the issues of unknown kind, without the bugs', async () => {
    const list = await features('kind=not-bug');
    expect(keys(list.rows)).toEqual(
      [
        `${APP}#1`,
        `${APP}#3`,
        `${APP}#4`,
        `${APP}#5`,
        `${APP}#6`,
        `${APP}#77`,
        `${LIB}#1`,
      ].sort(),
    );
    expect(list.rows.find((row) => row.number === 77)?.kind).toBeNull();
    expect(list.merged.issues).toBe(1);
    expect(list.kinds).toEqual({ feature: 6, bug: 2 });
  });

  it('combines with a milestone, counting milestones before it', async () => {
    const list = await features('kind=not-bug&milestone=2.1');
    expect(keys(list.rows)).toEqual([`${APP}#1`, `${LIB}#1`]);
    expect(list.kinds).toEqual({ feature: 2, bug: 1 });
    expect(list.milestones.find((entry) => entry.title === '2.1')?.issues).toBe(
      2,
    );
    expect(list.milestones.find((entry) => entry.title === '3.0')?.issues).toBe(
      0,
    );
  });

  it('keeps noWorkItem and totals, and adds listedTotals without the bugs', async () => {
    const all = await features('');
    const list = await features('kind=not-bug');
    expect(list.noWorkItem).toEqual(all.noWorkItem);
    expect(list.totals).toEqual(all.totals);
    expect(list.totals).toMatchObject({
      sessions: 2,
      apiCalls: 5,
      tokens: 500_000,
      unknownPriceCalls: 1,
    });
    const listed = list.listedTotals;
    if (listed === undefined) throw new Error('No listedTotals');
    expect(listed).toMatchObject({
      sessions: 2,
      apiCalls: 4,
      unknownPriceCalls: 0,
    });
    expect(listed.tokens).toBeCloseTo(300_000 + 200_000 / 3);
    expect(listed.costUsd).toBeCloseTo((all.totals.costUsd / 4) * (3 + 2 / 3));
  });

  it('computes listedTotals over the issues of the milestone only', async () => {
    const list = await features('kind=not-bug&milestone=2.1');
    const rowTokens = list.rows.reduce((sum, row) => sum + row.tokens, 0);
    expect(list.listedTotals?.tokens).toBeCloseTo(
      rowTokens + (list.noWorkItem?.tokens ?? 0),
      -1,
    );
    expect(list.listedTotals?.tokens).toBeLessThan(
      (await features('kind=not-bug')).listedTotals?.tokens ?? 0,
    );
  });

  it('answers listedTotals for not-bug only', async () => {
    for (const query of ['', 'kind=feature', 'kind=bug']) {
      expect(await features(query)).not.toHaveProperty('listedTotals');
    }
  });

  it('answers the list of no kind when no project has a bug label', async () => {
    await db.update(gitHostProject).set({ bugLabel: null });
    const all = await features('');
    const list = await features('kind=not-bug');
    expect(list.bugTickets).toBe(false);
    expect(keys(list.rows)).toEqual(keys(all.rows));
    expect(list.merged).toEqual(all.merged);
    expect(list.listedTotals).toEqual(all.totals);
  });
});
