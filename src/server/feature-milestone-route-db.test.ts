import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Database } from '../db/client.ts';
import { listFeatures, versionDetailOf } from '../features/query.ts';
import type {
  FeatureListResponse,
  FeatureResponse,
  FeatureRow,
} from '../features/types.ts';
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

beforeAll(async () => {
  ({ db, close } = await createTestDatabase());
  await seedMilestoneIssues(db);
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
      detail: (key, query) =>
        versionDetailOf(db, key, query, {
          config: DEFAULT_CONFIG,
          state: { inactiveAfterMinutes: 30 },
        }),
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

function rowOf(rows: readonly FeatureRow[], root: string, number: number) {
  const found = rows.find(
    (item) => item.project === root && item.number === number,
  );
  if (found === undefined) throw new Error(`No row ${root}#${String(number)}`);
  return found;
}

describe('/api/features with git host milestones', () => {
  it('gives each issue row its own milestone, or null', async () => {
    const { rows } = await features('');
    expect(rowOf(rows, APP, 1).milestone).toEqual({
      title: '2.1',
      state: 'open',
      dueOn: '2026-12-20',
    });
    expect(rowOf(rows, LIB, 1).milestone).toEqual({
      title: '2.1',
      state: 'closed',
      dueOn: '2026-12-01',
    });
    expect(rowOf(rows, APP, 4).milestone).toBeNull();
    expect(rowOf(rows, APP, 5).milestone).toBeNull();
    expect(rowOf(rows, APP, 77)).toMatchObject({
      issue: { status: 'not-found' },
      milestone: null,
    });
  });

  it('lists only the issues of a milestone title, with kinds and merged counted on them', async () => {
    const list = await features('milestone=2.1');
    expect(keys(list.rows)).toEqual([`${APP}#1`, `${APP}#2`, `${LIB}#1`]);
    expect(list.kinds).toEqual({ feature: 2, bug: 1 });
    expect(list.merged.issues).toBe(1);
    expect((await features('milestone=%202.1%20')).rows).toHaveLength(3);
  });

  it('counts kinds after the milestone filter and before the kind filter, and merged after both', async () => {
    const list = await features('milestone=2.1&kind=bug');
    expect(keys(list.rows)).toEqual([`${APP}#2`]);
    expect(list.kinds).toEqual({ feature: 2, bug: 1 });
    expect(list.merged.issues).toBe(0);
  });

  it('lists the collected issues without milestone for none, an unknown milestone id included', async () => {
    const list = await features('milestone=none');
    expect(keys(list.rows)).toEqual([`${APP}#4`, `${APP}#5`]);
    expect(list.kinds).toEqual({ feature: 2, bug: 0 });
  });

  it('answers no row for a title no project has, and matches the letter case exactly', async () => {
    for (const title of ['9.9', 'backlog']) {
      const list = await features(`milestone=${title}`);
      expect(list.rows).toEqual([]);
      expect(list.kinds).toEqual({ feature: 0, bug: 0 });
    }
  });

  it('ignores an empty milestone and keeps the first of a repeated one', async () => {
    const all = await features('');
    expect(keys((await features('milestone=')).rows)).toEqual(keys(all.rows));
    expect(keys((await features('milestone=%20')).rows)).toEqual(
      keys(all.rows),
    );
    expect(keys(all.rows)).toContain(`${APP}#77`);
    const first = await features('milestone=3.0&milestone=2.1');
    expect(keys(first.rows)).toEqual([`${LIB}#2`]);
  });

  it('lists every milestone title of the selection once, in order, with its issues', async () => {
    const { milestones } = await features('');
    expect(milestones).toEqual([
      { title: '2.1', state: 'open', dueOn: '2026-12-20', issues: 3 },
      { title: '3.0', state: 'open', dueOn: '2027-01-15', issues: 1 },
      { title: '2.9', state: 'open', dueOn: null, issues: 0 },
      { title: '2.10', state: 'open', dueOn: null, issues: 0 },
      { title: 'Backlog', state: 'open', dueOn: null, issues: 0 },
      { title: 'none', state: 'open', dueOn: null, issues: 1 },
      { title: '2.0', state: 'closed', dueOn: '2026-11-01', issues: 1 },
      { title: '1.0', state: 'closed', dueOn: '2026-05-01', issues: 0 },
      { title: 'Old', state: 'closed', dueOn: null, issues: 0 },
    ]);
  });

  it('counts the milestones after the kind filter and before the milestone filter', async () => {
    const { milestones } = await features('kind=bug&milestone=3.0');
    expect(milestones.map((entry) => [entry.title, entry.issues])).toEqual([
      ['2.1', 1],
      ['3.0', 1],
      ['2.9', 0],
      ['2.10', 0],
      ['Backlog', 0],
      ['none', 0],
      ['2.0', 0],
      ['1.0', 0],
      ['Old', 0],
    ]);
  });

  it('lists only the milestones of the selected project', async () => {
    const { milestones } = await features(`project=${encodeURIComponent(LIB)}`);
    expect(milestones.map((entry) => [entry.title, entry.state])).toEqual([
      ['3.0', 'open'],
      ['2.9', 'open'],
      ['2.1', 'closed'],
      ['1.0', 'closed'],
      ['Old', 'closed'],
    ]);
  });
});

describe('/api/features/<n> with a git host milestone', () => {
  async function detail(number: number, query = '') {
    const response = await server().request(
      `/api/features/${String(number)}?tz=UTC&period=all&project=${encodeURIComponent(APP)}${query}`,
    );
    const body = (await response.json()) as FeatureResponse;
    if (body.status !== 'ok') throw new Error(body.status);
    return body.feature;
  }

  it('gives the milestone beside the kind, or null', async () => {
    expect(await detail(1)).toMatchObject({
      kind: 'feature',
      milestone: { title: '2.1', state: 'open', dueOn: '2026-12-20' },
    });
    expect((await detail(5)).milestone).toBeNull();
    expect(await detail(77)).toMatchObject({
      issue: { status: 'not-found' },
      milestone: null,
    });
  });

  it("gives a bug's current milestone on an earlier version", async () => {
    const first = await detail(2, '&version=1');
    expect(first.version).toMatchObject({ number: 1, count: 2 });
    expect(first.milestone).toEqual({
      title: '2.1',
      state: 'open',
      dueOn: '2026-12-20',
    });
  });
});
