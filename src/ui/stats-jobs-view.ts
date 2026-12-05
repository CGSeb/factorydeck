import type {
  DeliveredCounts,
  OneRunCounts,
  RunBucket,
  RunCounts,
} from '../stats/types.ts';
import { MISSING } from './format.ts';
import type { CountRow } from './components/CountBars.tsx';
import type { StackBucket } from './components/StackBars.tsx';
import { isEnough, median, percentile } from './components/stats-math.ts';
import { shareOf, trendLabels, type Trend } from './stats-view.ts';

export const JOB_NOUN = { one: 'job', other: 'jobs' };
export const RUN_NOUN = { one: 'run', other: 'runs' };
export const FAILED_RUN_NOUN = { one: 'failed run', other: 'failed runs' };

export function runsEnded({ succeeded, failed, cancelled }: RunCounts): number {
  return succeeded + failed + cancelled;
}

export function jobsSummary(counts: RunCounts): string {
  const ended = runsEnded(counts);
  if (ended === 0) return 'No run ended';
  return `${String(ended)} ${ended === 1 ? 'run' : 'runs'} ended · ${String(counts.failed)} failed`;
}

export interface JobFigures {
  finished: number | null;
  settled: number;
  median: number | null;
  p90: number | null;
  timed: number;
}

export function jobFigures(counts: RunCounts): JobFigures {
  const settled = counts.succeeded + counts.failed;
  return {
    finished: shareOf(counts.succeeded, settled),
    settled,
    median: median(counts.durationsMs),
    p90: percentile(counts.durationsMs, 90),
    timed: counts.durationsMs.length,
  };
}

export interface DeliveryFigures {
  delivered: number | null;
  deliveredJobs: number;
  oneRun: number | null;
  oneRunJobs: number;
}

export function deliveryFigures(
  delivered: DeliveredCounts,
  oneRun: OneRunCounts,
): DeliveryFigures {
  return {
    delivered: shareOf(delivered.merged, delivered.jobs),
    deliveredJobs: delivered.jobs,
    oneRun: shareOf(oneRun.single, oneRun.jobs),
    oneRunJobs: oneRun.jobs,
  };
}

export const NOT_ENOUGH = 'Not enough data';

export function kindCell(
  value: number | null,
  runs: number,
  format: (value: number) => string,
): string {
  if (runs === 0 || value === null) return MISSING;
  return isEnough(runs) ? format(value) : NOT_ENOUGH;
}

export function causeRows(
  causes: readonly { cause: string; count: number }[],
): CountRow[] {
  return causes.map(({ cause, count }) => ({ label: cause, count }));
}

export function runBuckets(trend: Trend<RunBucket>, now: Date): StackBucket[] {
  const labels = trendLabels(trend, now);
  return trend.buckets.map((bucket, index) => ({
    label: labels[index] ?? '',
    values: [bucket.finished, bucket.failed, bucket.cancelled],
    text: `${String(bucket.finished)} finished · ${String(bucket.failed)} failed · ${String(bucket.cancelled)} cancelled`,
  }));
}
