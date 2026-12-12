import type { FeatureRow } from '../features/types.ts';
import type { MilestoneCount } from '../git-host/issue-milestones.ts';
import { hasListKind } from '../git-host/kind.ts';
import type { GitHostMilestone } from '../git-host/types.ts';
import { featureList, featuresResponse } from './feature-fixtures.ts';
import type { LoadFeatures } from './features-api.ts';
import { bugBoardFeatures } from './overview-fixtures.ts';

export const MILESTONES: GitHostMilestone[] = [
  { title: '2.1', state: 'open', dueOn: '2026-02-15' },
  { title: '3.0', state: 'open', dueOn: null },
  { title: '2.0', state: 'closed', dueOn: '2026-01-05' },
];

const ISSUE_MILESTONES: ReadonlyMap<number, string> = new Map([
  [61, '2.1'],
  [57, '2.1'],
  [63, '2.1'],
  [52, '2.1'],
  [48, '2.0'],
  [45, '2.0'],
  [30, '2.0'],
  [31, '2.0'],
]);

function milestoneOf(row: FeatureRow): GitHostMilestone | null {
  const title = ISSUE_MILESTONES.get(row.number ?? 0);
  return MILESTONES.find((milestone) => milestone.title === title) ?? null;
}

export const milestoneBoardFeatures: FeatureRow[] = bugBoardFeatures.map(
  (row) => ({ ...row, milestone: milestoneOf(row) }),
);

function matches(row: FeatureRow, milestone: string | null): boolean {
  if (milestone === null) return true;
  if (row.issue.status !== 'found') return false;
  if (milestone === 'none') return row.milestone === null;
  return row.milestone?.title === milestone;
}

function counts(
  catalog: readonly GitHostMilestone[],
  rows: readonly FeatureRow[],
): MilestoneCount[] {
  return catalog.map((milestone) => ({
    ...milestone,
    issues: rows.filter((row) => row.milestone?.title === milestone.title)
      .length,
  }));
}

export function milestoneLoaderOf(
  rows: FeatureRow[] = milestoneBoardFeatures,
  catalog: readonly GitHostMilestone[] = MILESTONES,
): LoadFeatures {
  return (_filters, kind = null, milestone = null) => {
    const inMilestone = rows.filter((row) => matches(row, milestone));
    const ofKind =
      kind === null ? rows : rows.filter((row) => hasListKind(row.kind, kind));
    return Promise.resolve(
      featuresResponse({
        ...featureList(inMilestone, undefined, { bugTickets: true, kind }),
        milestones: counts(catalog, ofKind),
      }),
    );
  };
}
