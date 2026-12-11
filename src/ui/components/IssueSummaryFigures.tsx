import type { ReactElement } from 'react';
import { MISSING, formatCount } from '../format.ts';
import { type ChartSegment, wholePercent } from './chart-math.ts';
import type { SerenityScore } from './SerenityBadge.tsx';
import { SplitBar } from './SplitBar.tsx';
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

export interface SummaryShare extends SummaryAmount {
  color: string;
}

export const ORCHESTRATION_SHARE = 'Orchestration share';

interface TilesProps {
  total: SummaryAmount;
  serenity: SerenityScore | null;
  rounds: number | null;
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

function SerenityTile({
  serenity,
}: {
  serenity: SerenityScore | null;
}): ReactElement {
  if (serenity === null) {
    return (
      <div className="fd-summary-tile">
        <p className="fd-summary-label">Serenity</p>
        <span className="fd-summary-figure">{MISSING}</span>
      </div>
    );
  }
  const below = serenity.score < serenity.threshold;
  return (
    <div className="fd-summary-tile" data-tone={below ? 'warning' : 'success'}>
      <p className="fd-summary-label">Serenity</p>
      <span className="fd-summary-figure" data-below={below}>
        {serenity.score}
      </span>
      {below ? <span className="fd-summary-below">below threshold</span> : null}
      {serenity.firstScore === undefined ? null : (
        <span className="fd-summary-from">from {serenity.firstScore}</span>
      )}
    </div>
  );
}

function byTokens(roles: readonly ChartSegment[]): ChartSegment[] {
  return [...roles].sort((left, right) => right.value - left.value);
}

function shareSegment(share: SummaryShare): ChartSegment {
  return {
    label: ORCHESTRATION_SHARE,
    value: totalTokens(share.counts),
    color: share.color,
    counts: share.counts,
    costUsd: share.costUsd,
  };
}

function LegendItem({
  segment,
  percent,
}: {
  segment: ChartSegment;
  percent?: number;
}): ReactElement {
  return (
    <li className="fd-summary-legend-item">
      <span className="fd-summary-legend-name">
        <span
          aria-hidden="true"
          className="fd-summary-legend-dot"
          style={{ background: segment.color }}
        />
        {segment.label}
      </span>
      <span className="fd-summary-legend-value">
        {segment.counts === undefined ? (
          formatCount(segment.value)
        ) : (
          <TokenAmount
            counts={segment.counts}
            costUsd={segment.costUsd ?? null}
          />
        )}
        {percent === undefined ? null : ` · ${String(percent)}%`}
      </span>
    </li>
  );
}

export function SummarySplit({
  roles,
  orchestration,
  total,
}: {
  roles: ChartSegment[];
  orchestration: SummaryShare | null;
  total: SummaryAmount;
}): ReactElement {
  const ordered = byTokens(roles);
  const share = orchestration === null ? null : shareSegment(orchestration);
  const segments = share === null ? ordered : [...ordered, share];
  if (segments.length === 0) {
    return (
      <div className="fd-summary-split">
        <p className="fd-summary-label">Split by role</p>
        <div role="group" aria-label="Tokens by role">
          <span className="fd-summary-figure">{MISSING}</span>
        </div>
      </div>
    );
  }
  return (
    <div className="fd-summary-split">
      <p className="fd-summary-label">Split by role</p>
      <SplitBar label="Tokens by role" segments={segments} height="medium" />
      <ul className="fd-summary-legend">
        {ordered.map((segment, index) => (
          <LegendItem
            key={`${String(index)} ${segment.label}`}
            segment={segment}
          />
        ))}
        {share === null ? null : (
          <LegendItem
            segment={share}
            percent={wholePercent(share.value, totalTokens(total.counts))}
          />
        )}
      </ul>
    </div>
  );
}

export function SummaryTiles({
  total,
  serenity,
  rounds,
}: TilesProps): ReactElement {
  return (
    <div className="fd-summary-tiles">
      <div className="fd-summary-tile">
        <p className="fd-summary-label">Tokens</p>
        <span className="fd-summary-figure">
          <Amount amount={total} size="strong" placement="below" />
        </span>
      </div>
      <SerenityTile serenity={serenity} />
      <div className="fd-summary-tile">
        <p className="fd-summary-label">Rounds</p>
        <span className="fd-summary-figure">
          {rounds === null ? MISSING : rounds}
        </span>
      </div>
    </div>
  );
}
