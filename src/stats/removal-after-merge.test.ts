import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Database } from '../db/client.ts';
import { gitHostProject } from '../db/schema.ts';
import { issueDetail } from '../git-host/query.ts';
import { createTestDatabase, testRemote } from '../test/postgres.ts';
import { type IssueSeed, mergedIssue, seedIssues } from '../test/stats-seed.ts';
import { autonomyStats } from './autonomy.ts';

const KEPT = '/work/kept';
const CLEANED = '/work/cleaned';
const NOW = new Date('2026-03-18T12:00:00Z');
const MERGED_AT = '2026-03-15T10:00:00Z';
const ASKED_AT = '2026-03-14T10:00:00Z';

let db: Database;
let close: () => Promise<void>;

function waited(project: string, removedAfterMerge: boolean): IssueSeed {
  return {
    ...mergedIssue(project, 1, MERGED_AT, []),
    needsSpec: [
      { added: true, at: ASKED_AT },
      ...(removedAfterMerge
        ? [{ added: false, at: '2026-03-16T10:00:00Z' }]
        : []),
    ],
  };
}

beforeAll(async () => {
  ({ db, close } = await createTestDatabase());
  await db.insert(gitHostProject).values(
    [KEPT, CLEANED].map((root) => ({
      remote: testRemote(root),
      autoMerge: true,
      gitHost: 'github',
      syncedFrom: NOW,
    })),
  );
  await seedIssues(db, [waited(KEPT, false), waited(CLEANED, true)]);
});

afterAll(async () => {
  await close();
});

function stats(project: string) {
  return autonomyStats(db, {
    period: 'all',
    timeZone: 'UTC',
    project,
    now: NOW,
  });
}

describe('a needs-spec removal after the merge', () => {
  it('changes no figure of /stats', async () => {
    const kept = await stats(KEPT);
    const cleaned = await stats(CLEANED);
    expect(kept.current.merged).toBe(1);
    expect(cleaned).toEqual(kept);
  });

  it('leaves the episode open on the issue page', async () => {
    const kept = await issueDetail(db, KEPT, 1);
    const cleaned = await issueDetail(db, CLEANED, 1);
    expect(cleaned?.milestones).toEqual([
      { kind: 'needs-spec', at: ASKED_AT, removedAt: null },
    ]);
    expect(cleaned?.milestones).toEqual(kept?.milestones);
  });
});
