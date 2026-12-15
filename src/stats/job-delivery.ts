import { type JobKind, JOB_KINDS } from '../runners/job-types.ts';
import type { Window } from './autonomy.ts';
import { inside } from './autonomy.ts';
import type { DeliveredCounts, OneRunCounts } from './types.ts';

export interface JobFacts {
  kind: JobKind | null;
  finishedAt: number;
  runs: number;
  firstStartedAt: number;
  latestSucceeded: boolean;
  mergedAt: number | null;
}

export interface JobRunRow {
  id: number;
  slug: string;
  issue: string;
  kind: string;
  finishedAt: Date | null;
  attempt: number;
  startedAt: Date;
  outcome: string | null;
}

const DELIVERING: readonly JobKind[] = ['build', 'fix'];

export function jobFacts(
  rows: readonly JobRunRow[],
  mergedAtOf: ReadonlyMap<string, number | null>,
): JobFacts[] {
  const byJob = new Map<number, JobRunRow[]>();
  for (const row of rows) {
    if (row.finishedAt === null) continue;
    byJob.set(row.id, [...(byJob.get(row.id) ?? []), row]);
  }
  return [...byJob.values()].flatMap((runs) => {
    const first = runs[0];
    if (first?.finishedAt == null) return [];
    const latest = runs.reduce(
      (a, b) => (b.attempt > a.attempt ? b : a),
      first,
    );
    return [
      {
        kind: JOB_KINDS.find((known) => known === first.kind) ?? null,
        finishedAt: first.finishedAt.getTime(),
        runs: runs.length,
        firstStartedAt: Math.min(...runs.map((run) => run.startedAt.getTime())),
        latestSucceeded: latest.outcome === 'succeeded',
        mergedAt: mergedAtOf.get(`${first.slug} ${first.issue}`) ?? null,
      },
    ];
  });
}

export function deliveredCounts(
  jobs: readonly JobFacts[],
  window: Window,
): DeliveredCounts {
  const delivering = jobs.filter(
    (item) =>
      item.kind !== null &&
      DELIVERING.includes(item.kind) &&
      inside(item.finishedAt, window),
  );
  return {
    jobs: delivering.length,
    merged: delivering.filter(
      (item) => item.mergedAt !== null && item.mergedAt >= item.firstStartedAt,
    ).length,
  };
}

export function oneRunCounts(
  jobs: readonly JobFacts[],
  window: Window,
): OneRunCounts {
  const finished = jobs.filter(
    (item) => item.latestSucceeded && inside(item.finishedAt, window),
  );
  return {
    jobs: finished.length,
    single: finished.filter((item) => item.runs === 1).length,
  };
}
