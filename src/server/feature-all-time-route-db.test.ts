import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Database } from '../db/client.ts';
import { apiCall, gitHostIssue, session, subAgent } from '../db/schema.ts';
import { versionDetailOf } from '../features/query.ts';
import type { FeatureResponse } from '../features/types.ts';
import { DEFAULT_CONFIG } from '../roles/config.ts';
import {
  APP as BUG_APP,
  bug,
  call,
  closedOn,
  day,
  reopenedOn,
  seedBugCalls,
  seedBugVersions,
} from '../test/bug-versions.ts';
import {
  APP,
  BUILD_AT,
  LIB,
  ago,
  seedCollectedIssues,
} from '../test/collected-issues.ts';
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

function server(db: Database) {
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
      list: () => Promise.reject(new Error('Not used')),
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

async function request(
  db: Database,
  root: string,
  number: number,
  query: string,
): Promise<Response> {
  return server(db).request(
    `/api/features/${String(number)}?tz=UTC&project=${encodeURIComponent(root)}&${query}`,
  );
}

async function detailOf(
  db: Database,
  root: string,
  number: number,
  query: string,
) {
  const answer = await request(db, root, number, query);
  expect(answer.status).toBe(200);
  const body = (await answer.json()) as FeatureResponse;
  if (body.status !== 'ok') throw new Error(body.status);
  return body.feature;
}

describe('/api/features/<n> allTime of a feature', () => {
  let db: Database;
  let close: () => Promise<void>;

  beforeAll(async () => {
    ({ db, close } = await createTestDatabase());
    await seedCollectedIssues(db);
  });

  afterAll(async () => {
    await close();
  });

  it('gives no session of all time to a collected issue no session names', async () => {
    const open = await detailOf(db, APP, 1, 'period=today');
    expect(open).toMatchObject({
      issue: { status: 'found' },
      threads: [],
      orchestration: null,
      allTime: { sessions: 0, lastAt: null },
    });
  });

  it('counts the sessions of all time of an issue with no call in the period', async () => {
    const nine = await detailOf(db, APP, 9, 'period=7d');
    expect(nine.threads).toEqual([]);
    expect(nine.orchestration).toBeNull();
    expect(nine.allTime.sessions).toBe(1);
    expect(nine.allTime.lastAt?.slice(0, 10)).toBe(
      ago(30).toISOString().slice(0, 10),
    );
  });

  it('leaves the orchestration share out of allTime', async () => {
    const eight = await detailOf(db, APP, 8, 'period=7d');
    expect(eight.orchestration).not.toBeNull();
    expect(eight.allTime).toEqual({
      sessions: 2,
      lastAt: BUILD_AT.toISOString(),
    });
  });

  it('shows an issue not collected that has calls at another time', async () => {
    const six = await detailOf(db, LIB, 6, 'period=today');
    expect(six.issue.status).not.toBe('found');
    expect(six.threads).toEqual([]);
    expect(six.allTime.sessions).toBe(1);
  });

  it('keeps answering not found for an unknown issue without call', async () => {
    const answer = await request(db, APP, 404, 'period=all');
    expect(answer.status).toBe(404);
    expect(await answer.json()).toMatchObject({ status: 'not-found' });
  });
});

describe('/api/features/<n> allTime of a bug', () => {
  let db: Database;
  let close: () => Promise<void>;

  beforeAll(async () => {
    ({ db, close } = await createTestDatabase());
    await seedBugVersions(db);
    await seedBugCalls(db);
    await db
      .insert(gitHostIssue)
      .values(bug(16, [closedOn(day(3)), reopenedOn(day(5))]));
    await db
      .insert(session)
      .values({ id: 's16', project: BUG_APP, title: 'Fix the import' });
    await db.insert(subAgent).values({
      sessionId: 's16',
      id: 'd16',
      agentType: 'debugger',
      description: 'Fix #16',
      firstAt: new Date(day(2)),
    });
    await db.insert(apiCall).values(call('s16', 700, day(2, 12), 'd16'));
  });

  afterAll(async () => {
    await close();
  });

  it('gives the same allTime with or without a version', async () => {
    const latest = await detailOf(db, BUG_APP, 10, 'period=all');
    const first = await detailOf(db, BUG_APP, 10, 'period=all&version=1');
    expect(first.version?.number).toBe(1);
    expect(latest.version?.number).toBe(2);
    expect(latest.allTime).toEqual({
      sessions: 1,
      lastAt: new Date(day(8)).toISOString(),
    });
    expect(first.allTime).toEqual(latest.allTime);
  });

  it('gives the whole history to a version with no call', async () => {
    const latest = await detailOf(db, BUG_APP, 16, 'period=today');
    expect(latest.version).toMatchObject({ number: 2, count: 2 });
    expect(latest.threads).toEqual([]);
    expect(latest.orchestration).toBeNull();
    expect(latest.allTime).toEqual({
      sessions: 1,
      lastAt: new Date(day(2, 12)).toISOString(),
    });
    const first = await detailOf(db, BUG_APP, 16, 'period=today&version=1');
    expect(first.threads).toHaveLength(1);
    expect(first.allTime).toEqual(latest.allTime);
  });

  it('gives no session of all time to a bug no session names, in any version', async () => {
    const never = { sessions: 0, lastAt: null };
    expect((await detailOf(db, BUG_APP, 11, 'period=all')).allTime).toEqual(
      never,
    );
    expect(
      (await detailOf(db, BUG_APP, 11, 'period=all&version=1')).allTime,
    ).toEqual(never);
  });
});
