import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Database } from '../db/client.ts';
import { gitHostProject } from '../db/schema.ts';
import { issueDetail } from '../git-host/query.ts';
import { createTestDatabase, testRemote } from '../test/postgres.ts';
import { type IssueSeed, mergedIssue, seedIssues } from '../test/stats-seed.ts';
import { autonomyStats } from './autonomy.ts';

const KEPT = '/work/kept';
const CLEANED = '/work/cleaned';
const REOPENED = '/work/reopened';
const NOW = new Date('2026-03-18T12:00:00Z');
const MERGED_AT = '2026-03-15T10:00:00Z';
const ASKED_AT = '2026-03-14T10:00:00Z';
const ASKED_AFTER_MERGE_AT = '2026-03-16T10:00:00Z';
const REMOVED_AT = '2026-03-17T10:00:00Z';

let db: Database;
let close: () => Promise<void>;

function waited(
  project: string,
  number: number,
  askedAt: string,
  removed: boolean,
): IssueSeed {
  return {
    ...mergedIssue(project, number, MERGED_AT, []),
    needsSpec: [
      { added: true, at: askedAt },
      ...(removed ? [{ added: false, at: REMOVED_AT }] : []),
    ],
  };
}

function reopened({ closedAt, ...issue }: IssueSeed): IssueSeed {
  expect(closedAt).toBe(MERGED_AT);
  return { ...issue, state: 'open' };
}

beforeAll(async () => {
  ({ db, close } = await createTestDatabase());
  await db.insert(gitHostProject).values(
    [KEPT, CLEANED, REOPENED].map((root) => ({
      remote: testRemote(root),
      autoMerge: true,
      gitHost: 'github',
      syncedFrom: NOW,
    })),
  );
  await seedIssues(db, [
    waited(KEPT, 1, ASKED_AT, false),
    waited(KEPT, 2, ASKED_AFTER_MERGE_AT, false),
    waited(CLEANED, 1, ASKED_AT, true),
    waited(CLEANED, 2, ASKED_AFTER_MERGE_AT, true),
    reopened(waited(REOPENED, 1, ASKED_AT, true)),
  ]);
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

describe('a needs-spec removal after the merge of a closed issue', () => {
  it('changes no figure of /stats', async () => {
    const kept = await stats(KEPT);
    const cleaned = await stats(CLEANED);
    expect(kept.current.merged).toBe(2);
    expect(cleaned).toEqual(kept);
  });

  it('leaves the episode open on the issue page', async () => {
    for (const [number, at] of [
      [1, ASKED_AT],
      [2, ASKED_AFTER_MERGE_AT],
    ] as const) {
      const kept = await issueDetail(db, KEPT, String(number));
      const cleaned = await issueDetail(db, CLEANED, String(number));
      expect(cleaned?.milestones).toEqual([
        { kind: 'needs-spec', at, removedAt: null },
      ]);
      expect(cleaned?.milestones).toEqual(kept?.milestones);
    }
  });
});

describe('a needs-spec removal after the merge of a reopened issue', () => {
  it('ends the wait in /stats and on the issue page', async () => {
    const reopened = await stats(REOPENED);
    expect(reopened.waitingNow).toBe(0);
    const detail = await issueDetail(db, REOPENED, '1');
    expect(detail?.milestones).toEqual([
      { kind: 'needs-spec', at: ASKED_AT, removedAt: REMOVED_AT },
    ]);
  });
});
