import { and, eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Database } from '../db/client.ts';
import { gitHostIssue } from '../db/schema.ts';
import { listFeatures, versionDetailOf } from '../features/query.ts';
import type {
  FeatureListResponse,
  FeatureResponse,
  FeatureRow,
} from '../features/types.ts';
import { DEFAULT_CONFIG } from '../roles/config.ts';
import { APP, LIB, seedMilestoneIssues } from '../test/milestone-issues.ts';
import { createTestDatabase, testRemote } from '../test/postgres.ts';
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
  await assign(APP, 1, [
    { login: 'alice', name: 'Alice' },
    { login: 'Bob', name: '' },
  ]);
  await assign(APP, 2, [{ login: 'carol', name: 'Carol' }]);
  await assign(LIB, 1, [{ login: 'dave', name: 'Dave' }]);
});

async function assign(
  root: string,
  number: number,
  assignees: { login: string; name: string }[],
): Promise<void> {
  await db
    .update(gitHostIssue)
    .set({ assignees })
    .where(
      and(
        eq(gitHostIssue.remote, testRemote(root)),
        eq(gitHostIssue.number, number),
      ),
    );
}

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

function rowOf(rows: readonly FeatureRow[], root: string, number: number) {
  const found = rows.find(
    (item) => item.project === root && item.number === number,
  );
  if (found === undefined) throw new Error(`No row ${root}#${String(number)}`);
  return found;
}

describe('/api/features with git host assignees', () => {
  it('gives each issue row its own assignees, or an empty list', async () => {
    const { rows } = await features('');
    expect(rowOf(rows, APP, 1).assignees).toEqual([
      { login: 'alice', name: 'Alice' },
      { login: 'Bob', name: '' },
    ]);
    expect(rowOf(rows, LIB, 1).assignees).toEqual([
      { login: 'dave', name: 'Dave' },
    ]);
    expect(rowOf(rows, APP, 4).assignees).toEqual([]);
    expect(rowOf(rows, APP, 77)).toMatchObject({
      issue: { status: 'not-found' },
      assignees: [],
    });
  });
});

describe('/api/features/<n> with git host assignees', () => {
  async function detail(number: number, query = '') {
    const response = await server().request(
      `/api/features/${String(number)}?tz=UTC&period=all&project=${encodeURIComponent(APP)}${query}`,
    );
    const body = (await response.json()) as FeatureResponse;
    if (body.status !== 'ok') throw new Error(body.status);
    return body.feature;
  }

  it('gives the assignees of the issue, or an empty list', async () => {
    expect((await detail(1)).assignees).toEqual([
      { login: 'alice', name: 'Alice' },
      { login: 'Bob', name: '' },
    ]);
    expect((await detail(4)).assignees).toEqual([]);
    expect(await detail(77)).toMatchObject({
      issue: { status: 'not-found' },
      assignees: [],
    });
  });

  it("gives a bug's current assignees on an earlier version", async () => {
    const first = await detail(2, '&version=1');
    expect(first.version).toMatchObject({ number: 1 });
    expect(first.assignees).toEqual([{ login: 'carol', name: 'Carol' }]);
  });
});
