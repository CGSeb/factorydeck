import { Fragment, type ReactElement, type ReactNode } from 'react';
import type {
  ChecksSummary,
  IssueAssignee,
  IssueStage,
  RequestState,
} from '../../git-host/types.ts';
import { MISSING, formatCount } from '../format.ts';
import { assigneesFullText } from './assignees.ts';
import { Aside } from './Aside.tsx';
import { type ChartSegment, wholePercent } from './chart-math.ts';
import { type RenderLink, renderAnchor } from './link.ts';
import { CHECKS_TEXT, requestStateText } from './request-text.ts';
import type { SerenityScore } from './SerenityBadge.tsx';
import { SplitBar } from './SplitBar.tsx';
import { SplitLegend } from './SplitLegend.tsx';
import { STAGE_BADGES } from './StageBadge.tsx';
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

export interface IssueSummaryProps {
  total: SummaryAmount;
  orchestration: SummaryAmount | null;
  roles: ChartSegment[];
  serenity: SerenityScore | null;
  rounds: number | null;
  pullRequest: SummaryPullRequest | null;
  checks: ChecksSummary | null;
  labels: string[] | null;
  reworked: boolean | null;
  frictions?: SummaryFrictions | undefined;
  assignees?: readonly IssueAssignee[] | null | undefined;
  blockedBy?: readonly SummaryBlocker[] | null | undefined;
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

function BlockersValue({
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

type DetailsProps = Pick<
  IssueSummaryProps,
  'pullRequest' | 'checks' | 'labels' | 'reworked' | 'frictions'
> & {
  assignees: readonly IssueAssignee[] | null;
  blockedBy: readonly SummaryBlocker[] | null;
  renderLink: RenderLink;
};

function Details({
  assignees,
  blockedBy,
  pullRequest,
  checks,
  labels,
  reworked,
  frictions,
  renderLink,
}: DetailsProps): ReactElement | null {
  const rows: { term: string; value: ReactElement | string }[] =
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
  if (labels !== null && labels.length > 0) {
    rows.push({ term: 'Labels', value: labels.join(', ') });
  }
  if (blockedBy !== null) {
    rows.push({
      term: 'Blocked by',
      value: <BlockersValue blockedBy={blockedBy} renderLink={renderLink} />,
    });
  }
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

export function IssueSummary({
  total,
  orchestration,
  roles,
  serenity,
  rounds,
  pullRequest,
  checks,
  labels,
  reworked,
  frictions,
  assignees = null,
  blockedBy = null,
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
      <Details
        assignees={assignees}
        blockedBy={blockedBy}
        pullRequest={pullRequest}
        checks={checks}
        labels={labels}
        reworked={reworked}
        frictions={frictions}
        renderLink={renderLink}
      />
    </Aside>
  );
}
