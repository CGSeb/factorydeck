import type { ReactElement } from 'react';
import type { FeatureRow } from '../features/types.ts';
import { BugBadge } from './components/BugBadge.tsx';
import { WaitingBadge } from './components/WaitingBadge.tsx';
import { waitingOn } from './components/waiting-on.ts';

export function IssueRowBadges({
  row,
}: {
  row: Pick<FeatureRow, 'kind' | 'outcome' | 'blockedBy'>;
}): ReactElement {
  const waiting = waitingOn(row.outcome?.stage, row.blockedBy);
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
    </>
  );
}
