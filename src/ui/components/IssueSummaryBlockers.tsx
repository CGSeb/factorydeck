import { displayReference } from '../../issues/reference.ts';
import type { ReactElement } from 'react';
import type { IssueStage } from '../../git-host/types.ts';
import { IssueSummaryJobs, type SummaryJob } from './IssueSummaryJobs.tsx';
import type { RenderLink } from './link.ts';
import { STAGE_BADGES } from './StageBadge.tsx';

export const NO_BLOCKER = 'None';

export type SummaryBlocker =
  | {
      reference: string;
      title: string;
      stage: IssueStage;
      href: string;
      done: boolean;
    }
  | { reference: string; title: null };

export function IssueSummaryBlockers({
  blockedBy,
  renderLink,
}: {
  blockedBy: readonly SummaryBlocker[];
  renderLink: RenderLink;
}): ReactElement | string {
  if (blockedBy.length === 0) return NO_BLOCKER;
  return (
    <ul className="fd-summary-blockers">
      {blockedBy.map((blocker) =>
        blocker.title === null ? (
          <li key={blocker.reference}>{displayReference(blocker.reference)}</li>
        ) : (
          <li
            key={blocker.reference}
            {...(blocker.done ? { 'data-muted': '' } : {})}
          >
            {renderLink({
              href: blocker.href,
              children: `${displayReference(blocker.reference)} ${blocker.title}`,
            })}
            {` · ${STAGE_BADGES[blocker.stage].text}`}
          </li>
        ),
      )}
    </ul>
  );
}

export type Row = { term: string; value: ReactElement | string };

export function workRows({
  blockedBy,
  jobs,
  renderLink,
}: {
  blockedBy: readonly SummaryBlocker[] | null;
  jobs: readonly SummaryJob[] | null;
  renderLink: RenderLink;
}): Row[] {
  const rows: Row[] = [];
  if (blockedBy !== null) {
    rows.push({
      term: 'Blocked by',
      value: (
        <IssueSummaryBlockers blockedBy={blockedBy} renderLink={renderLink} />
      ),
    });
  }
  if (jobs !== null) {
    rows.push({
      term: 'Jobs',
      value: <IssueSummaryJobs jobs={jobs} renderLink={renderLink} />,
    });
  }
  return rows;
}
