import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Database } from '../db/client.ts';
import { gitHostProject, project } from '../db/schema.ts';
import { listFeatures } from '../features/query.ts';
import type { FeatureListResponse, FeatureRow } from '../features/types.ts';
import { usageOverview } from '../overview/query.ts';
import { DEFAULT_CONFIG } from '../roles/config.ts';
import {
  APP,
  BUILD_AT,
  LIB,
  ORCHESTRATION_AT,
  ago,
  seedCollectedIssues,
} from '../test/collected-issues.ts';
import { createTestDatabase, testRemote } from '../test/postgres.ts';
import {
  unusedGitHost,
  unusedProjects,
  unusedRoles,
  unusedSkills,
  unusedStats,
  signedInAuth,
} from '../test/skill-source.ts';
import { createApp } from './app.ts';

let db: Database;
let close: () => Promise<void>;

beforeAll(async () => {
  ({ db, close } = await createTestDatabase());
  await seedCollectedIssues(db);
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
  const response = await server().request(`/api/features?tz=UTC&${query}`);
  expect(response.status).toBe(200);
  const body = (await response.json()) as FeatureListResponse;
  if (body.status !== 'ok') throw new Error(body.status);
  return body.list;
}

function keys(rows: readonly FeatureRow[]): string[] {
  return rows.map((row) => `${row.project}#${String(row.number)}`).sort();
}

function row(rows: readonly FeatureRow[], root: string, number: number) {
  const found = rows.find(
    (item) => item.project === root && item.number === number,
  );
  if (found === undefined) throw new Error(`No row ${root}#${String(number)}`);
  return found;
}

const NO_USAGE = {
  sessions: 0,
  apiCalls: 0,
  tokens: 0,
  tokenCounts: { input: 0, cacheWrite: 0, cacheRead: 0, output: 0 },
  costUsd: 0,
  orchestrationCostUsd: null,
  roles: [],
  lastAt: null,
};

describe('/api/features with collected issues', () => {
  it('lists the open issues, those merged or closed in the period and those with a call', async () => {
    const list = await features('period=7d');
    expect(keys(list.rows)).toEqual(
      [
        `${APP}#1`,
        `${APP}#3`,
        `${APP}#5`,
        `${APP}#6`,
        `${APP}#8`,
        `${APP}#9`,
        `${LIB}#6`,
      ].sort(),
    );
  });

  it('gives an open issue without call zero usage and no session of all time', async () => {
    const list = await features('period=today');
    const open = row(list.rows, APP, 1);
    expect(open).toMatchObject({
      ...NO_USAGE,
      issue: { status: 'found', title: 'Issue 1' },
      kind: 'feature',
      outcome: { stage: 'open', report: null },
      allTime: { sessions: 0, lastAt: null },
    });
  });

  it('counts the sessions of all time of an issue, whatever the period', async () => {
    const list = await features('period=7d');
    const nine = row(list.rows, APP, 9);
    expect(nine).toMatchObject(NO_USAGE);
    expect(nine.allTime.sessions).toBe(1);
    expect(nine.allTime.lastAt?.slice(0, 10)).toBe(
      ago(30).toISOString().slice(0, 10),
    );
    const eight = row(list.rows, APP, 8);
    expect(eight.sessions).toBe(1);
    expect(eight.allTime.sessions).toBe(2);
  });

  it('leaves the orchestration share out of the all-time figures', async () => {
    const list = await features('period=7d');
    const eight = row(list.rows, APP, 8);
    expect(eight.orchestrationCostUsd).toBeGreaterThan(0);
    expect(eight.allTime).toEqual({
      sessions: 2,
      lastAt: BUILD_AT.toISOString(),
    });
    expect(eight.allTime.lastAt).not.toBe(ORCHESTRATION_AT.toISOString());
  });

  it('leaves out an open issue whose request merged into another branch before the period', async () => {
    const week = await features('period=7d');
    expect(keys(week.rows)).not.toContain(`${APP}#2`);
    const all = await features('period=all');
    expect(row(all.rows, APP, 2).outcome?.stage).toBe('merged');
  });

  it('keeps a merged issue without call out of the merged figures', async () => {
    const list = await features('period=7d');
    expect(row(list.rows, APP, 3)).toMatchObject({
      ...NO_USAGE,
      outcome: { stage: 'merged' },
    });
    const eight = row(list.rows, APP, 8);
    expect(list.merged).toEqual({
      issues: 1,
      costPerIssueUsd: eight.costUsd,
      tokensPerIssue: eight.tokens,
      withoutPerson: 1,
      unknownPriceCalls: 0,
    });
    expect(keys(list.rows)).not.toContain(`${APP}#4`);
  });

  it('shows the issues closed without merge in the period, by close time or update time', async () => {
    const list = await features('period=7d');
    expect(row(list.rows, APP, 5).outcome?.stage).toBe('closed');
    expect(row(list.rows, APP, 6).outcome?.stage).toBe('closed');
    expect(keys(list.rows)).not.toContain(`${APP}#7`);
  });

  it('lists only the called issues of a project never collected', async () => {
    const list = await features(`period=7d&project=${encodeURIComponent(LIB)}`);
    expect(keys(list.rows)).toEqual([`${LIB}#6`]);
    expect(row(list.rows, LIB, 6).issue).toEqual({ status: 'not-collected' });
  });

  it('keeps the totals, the row without work item and the kinds in step', async () => {
    for (const period of ['today', '7d', 'all'] as const) {
      const list = await features(`period=${period}`);
      const overview = await usageOverview(db, { period, timeZone: 'UTC' });
      expect(list.totals.tokens).toBe(
        overview.totals.tokens.input +
          overview.totals.tokens.cacheWrite +
          overview.totals.tokens.cacheRead +
          overview.totals.tokens.output,
      );
      expect(list.totals.sessions).toBe(overview.totals.sessions);
      const shown = [...list.rows, list.noWorkItem].reduce(
        (sum, item) => sum + (item?.tokens ?? 0),
        0,
      );
      expect(shown).toBeCloseTo(list.totals.tokens);
      expect(list.kinds.feature + list.kinds.bug).toBe(
        list.rows.filter((item) => item.kind !== null).length,
      );
    }
    const week = await features('period=7d');
    expect(week.noWorkItem).toMatchObject({ tokens: 50_000, sessions: 1 });
  });

  it('filters the new list by kind', async () => {
    const list = await features('period=7d&kind=feature');
    expect(list.rows.every((item) => item.kind === 'feature')).toBe(true);
    expect(keys(list.rows)).toContain(`${APP}#1`);
    expect(list.kinds.feature).toBe(6);
  });

  it('lists the stored issues as last collected after a failed collection and a removed token', async () => {
    await db
      .update(gitHostProject)
      .set({ error: 'Bad credentials' })
      .where(eq(gitHostProject.remote, testRemote(APP)));
    await db
      .update(project)
      .set({ tokenCiphertext: null })
      .where(eq(project.slug, APP));
    const list = await features('period=7d');
    expect(keys(list.rows)).toContain(`${APP}#1`);
    expect(keys(list.rows)).toContain(`${APP}#3`);
    await db
      .update(gitHostProject)
      .set({ error: null })
      .where(eq(gitHostProject.remote, testRemote(APP)));
  });
});
