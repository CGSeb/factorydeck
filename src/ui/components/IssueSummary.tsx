import { Fragment, type ReactElement, type ReactNode } from 'react';
import type {
  ChecksSummary,
  IssueAssignee,
  RequestState,
} from '../../git-host/types.ts';
import { formatCount } from '../format.ts';
import { assigneesFullText } from './assignees.ts';
import { Aside } from './Aside.tsx';
import type { ChartSegment } from './chart-math.ts';
import {
  NO_BLOCKER,
  type Row,
  type SummaryBlocker,
  workRows,
} from './IssueSummaryBlockers.tsx';
import type { SummaryJob } from './IssueSummaryJobs.tsx';
import { type RenderLink, renderAnchor } from './link.ts';
import { CHECKS_TEXT, requestStateText } from './request-text.ts';
import type { SerenityScore } from './SerenityBadge.tsx';
import {
  ORCHESTRATION_SHARE,
  type SummaryAmount,
  type SummaryShare,
  SummarySplit,
  SummaryTiles,
} from './IssueSummaryFigures.tsx';
import './work.css';

export interface SummaryPullRequest {
  number: number;
  url: string;
  state: RequestState;
  draft: boolean;
}

export interface SummaryFrictions {
  count: number;
  href: string;
}

export const NO_FRICTION = 'None';

export const IGNORED_LABELS_TITLE =
  'The workflow status sets the flow state of a Linear or Jira ticket, so a label named like a status is ignored.';

export { NO_BLOCKER, type SummaryBlocker };
export { ORCHESTRATION_SHARE, type SummaryAmount, type SummaryShare };

export interface IssueSummaryProps {
  total: SummaryAmount;
  orchestration: SummaryShare | null;
  roles: ChartSegment[];
  serenity: SerenityScore | null;
  rounds: number | null;
  pullRequest: SummaryPullRequest | null;
  checks: ChecksSummary | null;
  labels: string[] | null;
  ignoredLabels?: readonly string[] | undefined;
  reworked: boolean | null;
  frictions?: SummaryFrictions | undefined;
  assignees?: readonly IssueAssignee[] | null | undefined;
  blockedBy?: readonly SummaryBlocker[] | null | undefined;
  jobs?: readonly SummaryJob[] | null | undefined;
  lead?: ReactNode;
  renderLink?: RenderLink;
}

function PullRequestValue({
  pullRequest,
}: {
  pullRequest: SummaryPullRequest;
}): ReactElement {
  return (
    <>
      <a href={pullRequest.url} target="_blank" rel="noreferrer">
        #{pullRequest.number}
      </a>{' '}
      {requestStateText(pullRequest).text}
    </>
  );
}

function labelRows(
  labels: string[] | null,
  ignoredLabels: readonly string[],
): Row[] {
  const rows: Row[] = [];
  if (labels !== null && labels.length > 0) {
    rows.push({ term: 'Labels', value: labels.join(', ') });
  }
  if (ignoredLabels.length > 0) {
    rows.push({
      term: 'Ignored labels',
      value: (
        <span title={IGNORED_LABELS_TITLE}>{ignoredLabels.join(', ')}</span>
      ),
    });
  }
  return rows;
}

type DetailsProps = Pick<
  IssueSummaryProps,
  'pullRequest' | 'checks' | 'labels' | 'reworked' | 'frictions'
> & {
  ignoredLabels: readonly string[];
  assignees: readonly IssueAssignee[] | null;
  blockedBy: readonly SummaryBlocker[] | null;
  jobs: readonly SummaryJob[] | null;
  renderLink: RenderLink;
};

function Details({
  assignees,
  blockedBy,
  jobs,
  pullRequest,
  checks,
  labels,
  ignoredLabels,
  reworked,
  frictions,
  renderLink,
}: DetailsProps): ReactElement | null {
  const rows: Row[] =
    assignees === null
      ? []
      : [{ term: 'Assignees', value: assigneesFullText(assignees) }];
  if (pullRequest !== null) {
    rows.push({
      term: 'Pull request',
      value: <PullRequestValue pullRequest={pullRequest} />,
    });
  }
  if (checks !== null) {
    rows.push({ term: 'Checks', value: CHECKS_TEXT[checks] });
  }
  rows.push(...labelRows(labels, ignoredLabels));
  rows.push(...workRows({ blockedBy, jobs, renderLink }));
  if (reworked !== null) {
    rows.push({ term: 'Reworked', value: reworked ? 'Yes' : 'No' });
  }
  if (frictions !== undefined) {
    rows.push({
      term: 'Frictions',
      value:
        frictions.count === 0
          ? NO_FRICTION
          : renderLink({
              href: frictions.href,
              children: formatCount(frictions.count),
            }),
    });
  }
  if (rows.length === 0) return null;
  return (
    <dl className="fd-summary-list">
      {rows.map((row) => (
        <Fragment key={row.term}>
          <dt>{row.term}</dt>
          <dd>{row.value}</dd>
        </Fragment>
      ))}
    </dl>
  );
}

export function IssueSummary({
  total,
  orchestration,
  roles,
  serenity,
  rounds,
  pullRequest,
  checks,
  labels,
  ignoredLabels = [],
  reworked,
  frictions,
  assignees = null,
  blockedBy = null,
  jobs = null,
  lead,
  renderLink = renderAnchor,
}: IssueSummaryProps): ReactElement {
  return (
    <Aside>
      {lead}
      <SummaryTiles total={total} serenity={serenity} rounds={rounds} />
      <SummarySplit roles={roles} orchestration={orchestration} total={total} />
      <Details
        assignees={assignees}
        blockedBy={blockedBy}
        jobs={jobs}
        pullRequest={pullRequest}
        checks={checks}
        labels={labels}
        ignoredLabels={ignoredLabels}
        reworked={reworked}
        frictions={frictions}
        renderLink={renderLink}
      />
    </Aside>
  );
}
