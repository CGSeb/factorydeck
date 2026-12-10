import type { ReactElement } from 'react';
import type { FeatureRow } from '../features/types.ts';
import { waitingBlockers } from '../git-host/waiting.ts';
import type { Period } from '../overview/types.ts';
import { BugBadge } from './components/BugBadge.tsx';
import { FailedJobsBadge } from './components/FailedJobsBadge.tsx';
import { shownFailedJobs } from './components/failed-jobs.ts';
import { type FocusAfter, WaitingBadge } from './components/WaitingBadge.tsx';
import { waitingOn } from './components/waiting-on.ts';
import { renderRouterLink } from './Layout.tsx';
import { type Builds, NO_BUILDS } from './use-builds.ts';
import { WaitingBlockers } from './WaitingBlockers.tsx';

const rowLink: FocusAfter = (badge) =>
  badge.closest('th')?.querySelector<HTMLElement>('.fd-issue-link') ?? null;

export function IssueRowBadges({
  row,
  period,
  builds = NO_BUILDS,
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
  period: Period;
  builds?: Builds;
}): ReactElement {
  const stage = row.outcome?.stage;
  const waiting = waitingOn(stage, row.blockedBy);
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
          <WaitingBadge waiting={waiting} focusAfter={rowLink}>
            <WaitingBlockers
              project={row.project}
              blockers={waitingBlockers(stage, row.blockedBy)}
              period={period}
              builds={builds}
            />
          </WaitingBadge>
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
