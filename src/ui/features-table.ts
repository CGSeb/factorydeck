import type { FeatureRow } from '../features/types.ts';
import type { GroupStripTokens } from './components/GroupStrip.tsx';
import {
  type ShownColumn,
  shownColumns,
} from './components/grouped-columns.ts';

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

export const FEATURE_TABLE_MIN_WIDTH = '1040px';

export function featureColumns(showProject: boolean): ShownColumn[] {
  return shownColumns([
    { label: 'Issue', width: 30 },
    { label: 'Project', width: 8, shown: showProject },
    { label: 'Split by role', width: 12 },
    { label: 'Sessions', width: 7, numeric: true },
    { label: 'Rounds', width: 7, numeric: true },
    { label: 'Serenity', width: 9, numeric: true },
    { label: 'Tokens', width: 8, numeric: true },
    { label: 'Last activity', width: 10 },
    { label: 'Job', width: 9 },
  ]);
}
