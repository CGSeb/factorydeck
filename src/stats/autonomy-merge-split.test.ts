import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Database } from '../db/client.ts';
import { gitHostIssue, gitHostProject, gitHostRequest } from '../db/schema.ts';
import type { IssueKind } from '../git-host/kind.ts';
import type { LabelChange, SerenityReport } from '../git-host/types.ts';
import { createTestDatabase, testRemote } from '../test/postgres.ts';
import { autonomyStats } from './autonomy.ts';

const APP = '/work/app';
const MANUAL = '/work/manual';
const EMPTY = '/work/empty';
const NOW = new Date('2026-03-18T12:00:00Z');
const LABELS = {
  ready: 'agent:ready',
  working: 'agent:working',
  needs_spec: 'agent:needs-spec',
  review: 'agent:review',
  blocked: 'agent:blocked',
};

let db: Database;
let close: () => Promise<void>;

function report(at: string, score = 90): SerenityReport {
  return { score, threshold: 80, rounds: 1, gatesPassed: true, at };
}

const asked: LabelChange[] = [
  { added: true, at: '2026-03-10T00:00:00Z' },
  { added: false, at: '2026-03-11T00:00:00Z' },
];

interface Seed {
  project: string;
  number: number;
  kind?: IssueKind;
  merged?: string;
  state?: 'open' | 'closed';
  needsSpec?: LabelChange[];
  reports?: SerenityReport[];
}

async function seed(issue: Seed): Promise<void> {
  const created = new Date('2026-01-01T00:00:00Z');
  const remote = testRemote(issue.project);
  const ref = String(issue.number);
  await db.insert(gitHostIssue).values({
    remote,
    ref,
    number: issue.number,
    title: `Issue ${ref}`,
    state: issue.state ?? (issue.merged === undefined ? 'open' : 'closed'),
    labels: issue.kind === 'bug' ? [{ name: 'bug', color: null }] : [],
    url: `https://git.example/issues/${ref}`,
    createdAt: created,
    updatedAt: created,
    needsSpec: issue.needsSpec ?? [],
  });
  if (issue.merged === undefined) return;
  const reports = issue.reports ?? [];
  await db.insert(gitHostRequest).values({
    remote,
    number: 100 + issue.number,
    title: `Request ${ref}`,
    state: 'merged',
    draft: false,
    headBranch: `feat/${ref}`,
    url: `https://git.example/pull/${ref}`,
    createdAt: created,
    mergedAt: new Date(issue.merged),
    updatedAt: new Date(issue.merged),
    closes: [ref],
    checks: 'passing',
    report: reports.at(-1) ?? null,
    reports,
  });
}

function stats(project: string | undefined, kind?: IssueKind) {
  return autonomyStats(db, {
    period: '7d',
    timeZone: 'UTC',
    project,
    kind,
    now: NOW,
  });
}

function split(counts: {
  merged: number;
  mergedWithoutPerson: number;
  mergedAfterPerson: number;
  mergedByPerson: number;
}) {
  const { merged, mergedWithoutPerson, mergedAfterPerson, mergedByPerson } =
    counts;
  return { merged, mergedWithoutPerson, mergedAfterPerson, mergedByPerson };
}

beforeAll(async () => {
  ({ db, close } = await createTestDatabase());
  await db.insert(gitHostProject).values(
    [
      { remote: testRemote(APP), autoMerge: true },
      { remote: testRemote(MANUAL), autoMerge: false },
      { remote: testRemote(EMPTY), autoMerge: true },
    ].map((row) => ({
      ...row,
      gitHost: 'github',
      syncedFrom: NOW,
      stageLabels: LABELS,
      bugLabel: 'bug',
    })),
  );
  await seed({
    project: APP,
    number: 1,
    merged: '2026-03-15T10:00:00Z',
    reports: [report('2026-03-15T08:00:00Z')],
  });
  await seed({
    project: APP,
    number: 2,
    kind: 'bug',
    merged: '2026-03-15T11:00:00Z',
    needsSpec: asked,
    reports: [report('2026-03-15T08:00:00Z')],
  });
  await seed({
    project: APP,
    number: 3,
    merged: '2026-03-16T10:00:00Z',
    reports: [report('2026-03-16T08:00:00Z', 60)],
  });
  await seed({
    project: APP,
    number: 4,
    kind: 'bug',
    merged: '2026-03-08T10:00:00Z',
    reports: [report('2026-03-08T08:00:00Z', 60)],
  });
  await seed({
    project: APP,
    number: 5,
    merged: '2026-03-01T10:00:00Z',
    needsSpec: asked,
  });
  await seed({ project: APP, number: 6 });
  await seed({ project: APP, number: 7, state: 'closed' });
  await seed({
    project: MANUAL,
    number: 1,
    kind: 'bug',
    merged: '2026-03-16T10:00:00Z',
    reports: [report('2026-03-16T08:00:00Z')],
  });
});

afterAll(async () => {
  await close();
});

describe('how the merged issues got merged', () => {
  it('splits the merges of the period and of the previous one by stage', async () => {
    const autonomy = await stats(APP);
    expect(split(autonomy.current)).toEqual({
      merged: 3,
      mergedWithoutPerson: 1,
      mergedAfterPerson: 1,
      mergedByPerson: 1,
    });
    expect(split(autonomy.previous ?? autonomy.current)).toEqual({
      merged: 1,
      mergedWithoutPerson: 0,
      mergedAfterPerson: 0,
      mergedByPerson: 1,
    });
  });

  it('counts a merge with a passing report as by a person when auto merge is off', async () => {
    const autonomy = await stats(MANUAL);
    expect(split(autonomy.current)).toEqual({
      merged: 1,
      mergedWithoutPerson: 0,
      mergedAfterPerson: 0,
      mergedByPerson: 1,
    });
  });

  it('matches the issues listed in the reasons', async () => {
    for (const project of [undefined, APP, MANUAL]) {
      const { current, reasons } = await stats(project);
      expect(current.mergedAfterPerson + current.mergedByPerson).toBe(
        reasons.total,
      );
    }
  });

  it('adds up by kind to the answer without kind, field by field', async () => {
    const all = await stats(undefined);
    const features = await stats(undefined, 'feature');
    const bugs = await stats(undefined, 'bug');
    expect(split(all.current)).toEqual({
      merged: 4,
      mergedWithoutPerson: 1,
      mergedAfterPerson: 1,
      mergedByPerson: 2,
    });
    for (const [counts, part] of [
      [all.current, [features.current, bugs.current]],
      [all.previous, [features.previous, bugs.previous]],
    ] as const) {
      for (const field of [
        'merged',
        'mergedWithoutPerson',
        'mergedAfterPerson',
        'mergedByPerson',
      ] as const) {
        expect((part[0]?.[field] ?? 0) + (part[1]?.[field] ?? 0)).toBe(
          counts?.[field],
        );
      }
    }
    expect(split(bugs.current)).toEqual({
      merged: 2,
      mergedWithoutPerson: 0,
      mergedAfterPerson: 1,
      mergedByPerson: 1,
    });
  });

  it('answers four zeros with no merged issue', async () => {
    expect(split((await stats(EMPTY)).current)).toEqual({
      merged: 0,
      mergedWithoutPerson: 0,
      mergedAfterPerson: 0,
      mergedByPerson: 0,
    });
    expect(split((await stats('/work/unknown')).current)).toEqual({
      merged: 0,
      mergedWithoutPerson: 0,
      mergedAfterPerson: 0,
      mergedByPerson: 0,
    });
  });
});
