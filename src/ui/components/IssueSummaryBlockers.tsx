import type { ReactElement } from 'react';
import type { IssueStage } from '../../git-host/types.ts';
import { IssueSummaryJobs, type SummaryJob } from './IssueSummaryJobs.tsx';
import type { RenderLink } from './link.ts';
import { STAGE_BADGES } from './StageBadge.tsx';

export const NO_BLOCKER = 'None';

export type SummaryBlocker =
  | {
      number: number;
      title: string;
      stage: IssueStage;
      href: string;
      done: boolean;
    }
  | { number: number; title: null };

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
          <li key={blocker.number}>#{blocker.number}</li>
        ) : (
          <li
            key={blocker.number}
            {...(blocker.done ? { 'data-muted': '' } : {})}
          >
            {renderLink({
              href: blocker.href,
              children: `#${String(blocker.number)} ${blocker.title}`,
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
