import type { AutonomyCounts } from '../stats/types.ts';

export type MergeWay = 'without' | 'after' | 'by';

export interface MergeSegment {
  way: MergeWay;
  count: number;
  label: string;
  fill: string;
  ink: string;
}

type MergeCounts = Pick<
  AutonomyCounts,
  'merged' | 'mergedWithoutPerson' | 'mergedAfterPerson' | 'mergedByPerson'
>;

const WAYS: readonly {
  way: MergeWay;
  label: string;
  stage: string;
  pill: string;
  count: (counts: MergeCounts) => number;
}[] = [
  {
    way: 'without',
    label: 'Without a person',
    stage: 'merged without a person',
    pill: 'merged',
    count: (counts) => counts.mergedWithoutPerson,
  },
  {
    way: 'after',
    label: 'After a person',
    stage: 'merged after a person',
    pill: 'review',
    count: (counts) => counts.mergedAfterPerson,
  },
  {
    way: 'by',
    label: 'By a person',
    stage: 'merged by a person',
    pill: 'ready',
    count: (counts) => counts.mergedByPerson,
  },
];

export function mergesTitle(merged: number): string {
  return merged === 1
    ? 'How the 1 merge happened'
    : `How the ${String(merged)} merges happened`;
}

export function mergesLabel(counts: MergeCounts): string {
  return WAYS.map(
    ({ stage, count }) => `${String(count(counts))} ${stage}`,
  ).join(', ');
}

export function mergeSegments(counts: MergeCounts): MergeSegment[] {
  return WAYS.map(({ way, label, pill, count }) => ({
    way,
    count: count(counts),
    label,
    fill: `var(--fd-pill-${pill}-bg)`,
    ink: `var(--fd-pill-${pill})`,
  })).filter((segment) => segment.count > 0);
}
