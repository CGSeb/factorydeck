import type { Allocation } from './allocate.ts';
import type { FeatureRow, MergedSummary } from './types.ts';
import { issueKey } from './values.ts';

const MERGED_STAGES: ReadonlySet<string> = new Set([
  'merged',
  'merged-by-person',
  'merged-after-person',
]);

function mergedUnknownPriceCalls(
  keys: Set<string>,
  allocation: Allocation,
): number {
  let calls = 0;
  for (const key of keys) {
    calls += allocation.issues.get(key)?.unknownPriceCalls ?? 0;
  }
  for (const pool of allocation.pools) {
    if (pool.keys.some((key) => keys.has(key))) calls += pool.unknownPriceCalls;
  }
  return calls;
}

export function mergedSummary(
  rows: FeatureRow[],
  allocation: Allocation,
): MergedSummary {
  const merged = rows.filter(
    (row) =>
      row.outcome !== null &&
      MERGED_STAGES.has(row.outcome.stage) &&
      allocation.issues.has(issueKey(row.project, row.reference)),
  );
  const keys = new Set(
    merged.map((row) => issueKey(row.project, row.reference)),
  );
  const unknownPriceCalls = mergedUnknownPriceCalls(keys, allocation);
  if (merged.length === 0) {
    return {
      issues: 0,
      costPerIssueUsd: null,
      tokensPerIssue: null,
      withoutPerson: null,
      unknownPriceCalls,
    };
  }
  const cost = merged.reduce((sum, row) => sum + (row.costUsd ?? 0), 0);
  const tokens = merged.reduce((sum, row) => sum + row.tokens, 0);
  const withoutPerson = merged.filter(
    (row) => row.outcome?.stage === 'merged',
  ).length;
  return {
    issues: merged.length,
    costPerIssueUsd: cost / merged.length,
    tokensPerIssue: Math.round(tokens / merged.length),
    withoutPerson: withoutPerson / merged.length,
    unknownPriceCalls,
  };
}
