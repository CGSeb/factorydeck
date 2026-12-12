import type { FeatureRow } from '../features/types.ts';
import type { GroupStripTokens } from './components/GroupStrip.tsx';
import type { GroupColumn } from './components/grouped-columns.ts';

export function groupTokens(members: readonly FeatureRow[]): GroupStripTokens {
  const priced = members.filter((row) => row.costUsd !== null);
  return {
    counts: {
      input: members.reduce((sum, row) => sum + row.tokenCounts.input, 0),
      output: members.reduce((sum, row) => sum + row.tokenCounts.output, 0),
      cacheRead: members.reduce(
        (sum, row) => sum + row.tokenCounts.cacheRead,
        0,
      ),
      cacheWrite: members.reduce(
        (sum, row) => sum + row.tokenCounts.cacheWrite,
        0,
      ),
    },
    costUsd:
      members.length > 0 && priced.length === 0
        ? null
        : priced.reduce((sum, row) => sum + (row.costUsd ?? 0), 0),
    unknownPriceCalls: members
      .filter((row) => row.costUsd === null)
      .reduce((sum, row) => sum + row.apiCalls, 0),
  };
}

export function featureColumns(): GroupColumn[] {
  return [
    { key: 'title', label: 'Issue' },
    { key: 'split', label: 'Split by role' },
    { key: 'rounds', label: 'Rounds', numeric: true },
    { key: 'serenity', label: 'Serenity', numeric: true },
    { key: 'activity', label: 'Last activity' },
    { key: 'job', label: 'Job' },
  ];
}
