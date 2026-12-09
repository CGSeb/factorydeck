import { Fragment, type ReactElement, type ReactNode } from 'react';
import type {
  ChecksSummary,
  IssueAssignee,
  RequestState,
} from '../../git-host/types.ts';
import { MISSING, formatCount } from '../format.ts';
import { assigneesFullText } from './assignees.ts';
import { Aside } from './Aside.tsx';
import { type ChartSegment, wholePercent } from './chart-math.ts';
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
import { SplitBar } from './SplitBar.tsx';
import { SplitLegend } from './SplitLegend.tsx';
import {
  TokenAmount,
  type TokenAmountPlacement,
  type TokenAmountSize,
} from './TokenAmount.tsx';
import { type TokenCounts, totalTokens } from './token-amount.ts';
import './work.css';

export interface SummaryAmount {
  counts: TokenCounts;
  costUsd: number | null;
  unknownPriceCalls?: number;
}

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

export interface IssueSummaryProps {
  total: SummaryAmount;
  orchestration: SummaryAmount | null;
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

function Amount({
  amount,
  size = 'inline',
  placement = 'above',
}: {
  amount: SummaryAmount;
  size?: TokenAmountSize;
  placement?: TokenAmountPlacement;
}): ReactElement {
  return (
    <TokenAmount
      counts={amount.counts}
      costUsd={amount.costUsd}
      unknownPriceCalls={amount.unknownPriceCalls ?? 0}
      size={size}
      placement={placement}
    />
  );
}

function SerenityFigure({
  serenity,
}: {
  serenity: SerenityScore | null;
}): ReactElement {
  if (serenity === null) {
    return <span className="fd-summary-figure">{MISSING}</span>;
  }
  const below = serenity.score < serenity.threshold;
  return (
    <span className="fd-summary-figure" data-below={below}>
      {serenity.score}
      {below ? (
        <>
          {' '}
          <span className="fd-summary-below">below threshold</span>
        </>
      ) : null}
      {serenity.firstScore === undefined ? null : (
        <>
          {' '}
          <span className="fd-summary-from">from {serenity.firstScore}</span>
        </>
      )}
    </span>
  );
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

function RoleSplit({ roles }: { roles: ChartSegment[] }): ReactElement {
  if (roles.length === 0) {
    return (
      <div role="group" aria-label="Tokens by role">
        <span className="fd-summary-figure">{MISSING}</span>
      </div>
    );
  }
  return (
    <div className="fd-summary-split">
      <SplitBar label="Tokens by role" segments={roles} height="medium" />
      <SplitLegend segments={roles} />
    </div>
  );
}

function Figures({
  serenity,
  rounds,
}: Pick<IssueSummaryProps, 'serenity' | 'rounds'>): ReactElement {
  return (
    <div className="fd-summary-figures">
      <div>
        <p className="fd-summary-label">Serenity</p>
        <SerenityFigure serenity={serenity} />
      </div>
      <div>
        <p className="fd-summary-label">Review rounds</p>
        <span className="fd-summary-figure">
          {rounds === null ? MISSING : rounds}
        </span>
      </div>
    </div>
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
      <div>
        <p className="fd-summary-label">Tokens</p>
        <Amount amount={total} size="figure" placement="below" />
        {orchestration === null ? null : (
          <p className="fd-summary-orchestration">
            Orchestration <Amount amount={orchestration} /> ·{' '}
            {wholePercent(
              totalTokens(orchestration.counts),
              totalTokens(total.counts),
            )}
            % of the tokens
          </p>
        )}
      </div>
      <RoleSplit roles={roles} />
      <Figures serenity={serenity} rounds={rounds} />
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
