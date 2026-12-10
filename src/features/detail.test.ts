import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Database } from '../db/client.ts';
import { DEFAULT_CONFIG } from '../roles/config.ts';
import {
  APP,
  LIB,
  allTime,
  seedFeatures,
  state,
  week,
} from '../test/features.ts';
import { createTestDatabase } from '../test/postgres.ts';
import { featureDetail } from './query.ts';

const RECENT = new Date('2026-03-12T10:00:00Z');

let db: Database;
let close: () => Promise<void>;

beforeAll(async () => {
  ({ db, close } = await createTestDatabase());
  await seedFeatures(db);
});

afterAll(async () => {
  await close();
});

function near(value: number): number {
  return expect.closeTo(value, 6) as number;
}

describe('featureDetail', () => {
  it('splits an issue by role, with its orchestration share and sessions', async () => {
    const detail = await featureDetail(
      db,
      { project: APP, reference: '7' },
      week,
      {
        config: DEFAULT_CONFIG,
        state,
      },
    );
    expect(detail?.issue.status).toBe('found');
    expect(detail?.kind).toBe('feature');
    expect(detail?.detail?.outcome.stage).toBe('merged');
    expect(detail?.roles).toEqual([
      {
        role: 'builder',
        threads: 2,
        apiCalls: 2,
        tokens: 3_200_000,
        tokenCounts: {
          input: 3_200_000,
          cacheWrite: 0,
          cacheRead: 0,
          output: 0,
        },
        costUsd: near(6.4),
      },
    ]);
    expect(detail?.orchestration).toEqual({
      role: 'Orchestration',
      threads: 1,
      apiCalls: 2,
      tokens: 825_000,
      tokenCounts: { input: 825_000, cacheWrite: 0, cacheRead: 0, output: 0 },
      costUsd: near(1.5),
    });
    expect(detail?.sessions).toEqual([
      {
        id: 's1',
        title: 'Build queue',
        state: 'inactive',
        lastAt: RECENT.toISOString(),
        tokens: 3_825_000,
        tokenCounts: {
          input: 3_825_000,
          cacheWrite: 0,
          cacheRead: 0,
          output: 0,
        },
        costUsd: near(7.5),
      },
      expect.objectContaining({
        id: 's2',
        tokens: 200_000,
        costUsd: near(0.4),
      }),
    ]);
  });

  it('gives a bug the milestones of its whole version, whatever the period', async () => {
    const context = { config: DEFAULT_CONFIG, state };
    const key = { project: APP, reference: '8' };
    const recent = await featureDetail(db, key, week, context);
    const all = await featureDetail(db, key, allTime, context);
    expect(
      recent?.detail?.milestones.map((milestone) => milestone.kind),
    ).toEqual(['report', 'needs-spec', 'report']);
    expect(all?.detail?.milestones).toEqual(recent?.detail?.milestones);
    expect(recent?.detail?.milestones.at(-1)).toEqual({
      kind: 'report',
      at: '2026-03-12T10:00:00.000Z',
      request: { number: 102, url: 'https://git.example/app/pull/102' },
      score: 60,
      threshold: 80,
      refused: true,
      reasons: ['below-threshold'],
      body: null,
      commentUrl: null,
    });
  });

  it('keeps the calls of a main thread with a work item on it', async () => {
    const detail = await featureDetail(
      db,
      { project: APP, reference: '9' },
      week,
      {
        config: DEFAULT_CONFIG,
        state,
      },
    );
    expect(detail?.roles.map((row) => [row.role, row.tokens])).toEqual([
      ['main', 400_000],
    ]);
    expect(detail?.orchestration).toBeNull();
  });

  it('shows a collected issue with no call in the period', async () => {
    const detail = await featureDetail(
      db,
      { project: APP, reference: '10' },
      week,
      {
        config: DEFAULT_CONFIG,
        state,
      },
    );
    expect(detail).toMatchObject({
      roles: [],
      sessions: [],
      orchestration: null,
    });
    expect(detail?.detail?.title).toBe('Issue 10');
  });

  it('knows an issue of a project never collected by its older calls', async () => {
    const detail = await featureDetail(
      db,
      { project: LIB, reference: '3' },
      week,
      {
        config: DEFAULT_CONFIG,
        state,
      },
    );
    expect(detail).toMatchObject({
      issue: { status: 'not-collected' },
      kind: null,
      detail: null,
      roles: [],
    });
  });

  it('gives the kind of a bug from its labels', async () => {
    const detail = await featureDetail(
      db,
      { project: APP, reference: '8' },
      week,
      {
        config: DEFAULT_CONFIG,
        state,
      },
    );
    expect(detail?.kind).toBe('bug');
  });

  it('does not know an issue with no call and no record', async () => {
    for (const key of [
      { project: APP, reference: '12345' },
      { project: '/work/none', reference: '7' },
    ]) {
      expect(
        await featureDetail(db, key, allTime, {
          config: DEFAULT_CONFIG,
          state,
        }),
      ).toBeUndefined();
    }
  });
});
