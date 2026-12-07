import type { ReactElement } from 'react';
import type { FeatureRow } from '../features/types.ts';
import { BugBadge } from './components/BugBadge.tsx';
import { FailedJobsBadge } from './components/FailedJobsBadge.tsx';
import { shownFailedJobs } from './components/failed-jobs.ts';
import { WaitingBadge } from './components/WaitingBadge.tsx';
import { waitingOn } from './components/waiting-on.ts';
import { renderRouterLink } from './Layout.tsx';

export function IssueRowBadges({
  row,
}: {
  row: Pick<
    FeatureRow,
    | 'project'
    | 'reference'
    | 'kind'
    | 'outcome'
    | 'blockedBy'
    | 'job'
    | 'failedJobs'
  >;
}): ReactElement {
  const waiting = waitingOn(row.outcome?.stage, row.blockedBy);
  const failed = shownFailedJobs(row);
  return (
    <>
      {row.kind === 'bug' && (
        <>
          {' '}
          <BugBadge />
        </>
      )}
      {waiting !== null && (
        <>
          {' '}
          <WaitingBadge waiting={waiting} />
        </>
      )}
      {failed > 0 && (
        <>
          {' '}
          <FailedJobsBadge
            count={failed}
            project={row.project}
            reference={row.reference}
            renderLink={renderRouterLink}
          />
        </>
      )}
    </>
  );
}
