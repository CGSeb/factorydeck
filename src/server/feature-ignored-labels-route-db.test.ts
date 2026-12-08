import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Database } from '../db/client.ts';
import { gitHostIssue } from '../db/schema.ts';
import { versionDetailOf } from '../features/query.ts';
import type { FeatureResponse } from '../features/types.ts';
import { DEFAULT_CONFIG } from '../roles/config.ts';
import { APP, seedMilestoneIssues } from '../test/milestone-issues.ts';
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

function ticket(ref: string, ignoredLabels: string[]) {
  return {
    remote: testRemote(APP),
    ref,
    number: null,
    title: `Ticket ${ref}`,
    state: 'open',
    labels: [{ name: 'spec', color: '#26b5ce' }],
    url: `https://linear.app/example/issue/${ref}`,
    createdAt: new Date('2026-03-01T10:00:00Z'),
    updatedAt: new Date('2026-03-02T10:00:00Z'),
    ignoredLabels,
  };
}

beforeAll(async () => {
  ({ db, close } = await createTestDatabase());
  await seedMilestoneIssues(db);
  await db
    .insert(gitHostIssue)
    .values([
      ticket('ENG-7', ['ready for agent', 'Blocked ']),
      ticket('ENG-8', []),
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

async function detail(reference: string) {
  const response = await server().request(
    `/api/features/${reference}?tz=UTC&period=all&project=${encodeURIComponent(APP)}`,
  );
  const body = (await response.json()) as FeatureResponse;
  if (body.status !== 'ok') throw new Error(body.status);
  return body.feature;
}

describe('/api/features/<reference> with ignored Linear labels', () => {
  it('gives the ticket its ignored labels as stored', async () => {
    expect(await detail('ENG-7')).toMatchObject({
      reference: 'ENG-7',
      issue: { status: 'found' },
      ignoredLabels: ['ready for agent', 'Blocked '],
    });
  });

  it('gives an empty list for a ticket with nothing ignored, a git host issue and an issue not found', async () => {
    expect((await detail('ENG-8')).ignoredLabels).toEqual([]);
    expect(await detail('2')).toMatchObject({
      issue: { status: 'found' },
      ignoredLabels: [],
    });
    expect(await detail('77')).toMatchObject({
      issue: { status: 'not-found' },
      ignoredLabels: [],
    });
  });
});
