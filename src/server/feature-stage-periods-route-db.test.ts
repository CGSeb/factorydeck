import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Database } from '../db/client.ts';
import { gitHostIssue, gitHostRequest } from '../db/schema.ts';
import { versionDetailOf } from '../features/query.ts';
import type { FeatureResponse } from '../features/types.ts';
import type { LabelChange } from '../git-host/types.ts';
import { DEFAULT_CONFIG } from '../roles/config.ts';
import {
  APP,
  CREATED,
  bug,
  closedOn,
  day,
  request as mergeRequest,
  seedBugVersions,
} from '../test/bug-versions.ts';
import { LIB, seedCollectedIssues } from '../test/collected-issues.ts';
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

function request(
  db: Database,
  root: string,
  number: number,
  query = 'period=today',
): Promise<Response> {
  return Promise.resolve(
    server(db).request(
      `/api/features/${String(number)}?tz=UTC&project=${encodeURIComponent(root)}&${query}`,
    ),
  );
}

async function periodsOf(
  db: Database,
  root: string,
  number: number,
  query?: string,
) {
  const answer = await request(db, root, number, query);
  expect(answer.status).toBe(200);
  const body = (await answer.json()) as FeatureResponse;
  if (body.status !== 'ok') throw new Error(body.status);
  return body.feature.stagePeriods;
}

function on(at: string): LabelChange {
  return { added: true, at };
}

function off(at: string): LabelChange {
  return { added: false, at };
}

describe('/api/features/<n> stagePeriods', () => {
  let db: Database;
  let close: () => Promise<void>;

  beforeAll(async () => {
    ({ db, close } = await createTestDatabase());
    await seedBugVersions(db);
    await db.insert(gitHostIssue).values({
      ...bug(40, [closedOn(day(5))], { state: 'closed' }),
      labels: [{ name: 'spec', color: null }],
      ready: [on(day(2)), off(day(3))],
      working: [on(day(3)), off(day(4))],
      review: [on(day(4)), off(day(6))],
    });
    await db
      .insert(gitHostRequest)
      .values(mergeRequest(41, 40, { createdAt: day(3), mergedAt: day(5) }));
    await db
      .update(gitHostIssue)
      .set({
        working: [on(day(2)), off(day(4)), on(day(6))],
        review: [on(day(4)), off(day(6))],
      })
      .where(eq(gitHostIssue.ref, '10'));
    await db
      .update(gitHostIssue)
      .set({ working: [on(day(3, 12))] })
      .where(eq(gitHostIssue.ref, '11'));
  });

  afterAll(async () => {
    await close();
  });

  it('gives a merged feature its whole trip, whatever the period', async () => {
    const trip = [
      { group: 'backlog', from: CREATED, until: day(2) },
      { group: 'ready', from: day(2), until: day(3) },
      { group: 'working', from: day(3), until: day(4) },
      { group: 'in-review', from: day(4), until: day(5) },
      { group: 'merged', from: day(5), until: null },
    ];
    expect(await periodsOf(db, APP, 40)).toEqual(trip);
    expect(await periodsOf(db, APP, 40, 'period=all')).toEqual(trip);
  });

  it("gives each version of a bug its own periods, ending with that version's merge", async () => {
    expect(await periodsOf(db, APP, 10, 'period=today&version=1')).toEqual([
      { group: 'backlog', from: CREATED, until: day(2) },
      { group: 'working', from: day(2), until: day(3) },
      { group: 'merged', from: day(3), until: null },
    ]);
    expect(await periodsOf(db, APP, 10, 'period=today&version=2')).toEqual([
      { group: 'in-review', from: day(5), until: day(6) },
      { group: 'working', from: day(6), until: day(7) },
      { group: 'merged', from: day(7), until: null },
    ]);
    expect(await periodsOf(db, APP, 10)).toEqual(
      await periodsOf(db, APP, 10, 'period=today&version=2'),
    );
  });

  it("compares an earlier version with that version's stage, not the latest one's", async () => {
    expect(await periodsOf(db, APP, 11, 'period=today&version=1')).toEqual([
      { group: 'backlog', from: CREATED, until: day(2) },
    ]);
    expect(await periodsOf(db, APP, 11, 'period=today&version=2')).toEqual([
      { group: 'backlog', from: day(3), until: day(3, 12) },
      { group: 'working', from: day(3, 12), until: day(4) },
    ]);
    expect(await periodsOf(db, APP, 11)).toEqual([
      { group: 'working', from: day(5), until: null },
    ]);
  });

  it('adds a last period from an unknown time when the stored history disagrees with the stage', async () => {
    expect(await periodsOf(db, APP, 15)).toEqual([
      { group: 'backlog', from: CREATED, until: null },
      { group: 'ready', from: null, until: null },
    ]);
  });
});

describe('/api/features/<n> stagePeriods of an issue not collected', () => {
  let db: Database;
  let close: () => Promise<void>;

  beforeAll(async () => {
    ({ db, close } = await createTestDatabase());
    await seedCollectedIssues(db);
  });

  afterAll(async () => {
    await close();
  });

  it('is empty for an issue known by its sessions only', async () => {
    const answer = await request(db, LIB, 6, 'period=all');
    const body = (await answer.json()) as FeatureResponse;
    expect(body).toMatchObject({
      status: 'ok',
      feature: { issue: { status: 'not-collected' }, stagePeriods: [] },
    });
  });

  it('keeps the 404 answer of an unknown issue, without stagePeriods', async () => {
    const answer = await request(db, LIB, 404, 'period=all');
    expect(answer.status).toBe(404);
    const body = (await answer.json()) as Record<string, unknown>;
    expect(Object.keys(body).sort()).toEqual(['refreshSeconds', 'status']);
    expect(body['status']).toBe('not-found');
  });
});
