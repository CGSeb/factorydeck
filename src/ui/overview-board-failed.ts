import type { FeatureRow } from '../features/types.ts';
import type { IssueCardBadge } from './components/IssueCard.tsx';
import { shownFailedJobs } from './components/failed-jobs.ts';

export function withFailedJobsBadge(
  row: FeatureRow,
  badge: IssueCardBadge | IssueCardBadge[] | undefined,
): IssueCardBadge | IssueCardBadge[] | undefined {
  const count = shownFailedJobs(row);
  if (count === 0) return badge;
  const others = badge === undefined ? [] : 'kind' in badge ? [badge] : badge;
  return [
    ...others,
    { kind: 'failed', count, project: row.project, reference: row.reference },
  ];
}
