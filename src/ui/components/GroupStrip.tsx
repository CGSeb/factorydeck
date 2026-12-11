import type { ReactElement } from 'react';
import { type GroupMarker, GroupMarkerDot } from './DataTable.tsx';
import { cellStyle } from './strip-ink.ts';
import { TokenAmount } from './TokenAmount.tsx';
import type { TokenCounts } from './token-amount.ts';
import './controls.css';
import './skeleton.css';

export interface GroupStripTokens {
  counts: TokenCounts;
  costUsd: number | null;
  unknownPriceCalls?: number;
}

export interface GroupStripItem<G extends string> {
  group: G;
  label: string;
  marker: GroupMarker;
  count?: number;
  tone?: 'success';
  tokens?: GroupStripTokens;
  note?: string;
}

export interface GroupStripProps<G extends string> {
  label: string;
  items: readonly GroupStripItem<G>[];
  value: G | null;
  onChange: (group: G | null) => void;
  pending?: boolean;
}

function StripCount({
  count,
  pending,
}: {
  count: number | undefined;
  pending: boolean;
}): ReactElement {
  return (
    <span className="fd-group-strip-count">
      {pending && count === undefined ? (
        <span
          aria-hidden="true"
          className="fd-skeleton-shape fd-group-strip-count-skeleton"
        />
      ) : (
        count
      )}
    </span>
  );
}

function StripNote({
  note,
  count,
}: {
  note: string | undefined;
  count: number | undefined;
}): ReactElement | null {
  if (note === undefined) return null;
  return (
    <span
      className="fd-group-strip-note"
      aria-hidden={count === undefined || undefined}
      data-pending={count === undefined}
    >
      {note}
    </span>
  );
}

export function GroupStrip<G extends string>({
  label,
  items,
  value,
  onChange,
  pending = false,
}: GroupStripProps<G>): ReactElement {
  return (
    <div className="fd-group-strip">
      <div
        className="fd-group-strip-grid"
        role="group"
        aria-label={label}
        data-chosen={value !== null}
      >
        {items.map((item) => {
          const selected = item.group === value;
          return (
            <div
              key={item.group}
              className="fd-group-strip-cell"
              data-selected={selected}
              data-tone={item.tone}
              style={cellStyle(item.marker)}
            >
              <button
                type="button"
                className="fd-control fd-group-strip-button"
                aria-pressed={selected}
                onClick={() => onChange(selected ? null : item.group)}
              >
                <span className="fd-group-strip-name">
                  <GroupMarkerDot marker={item.marker} />
                  {item.label}
                </span>
                <StripCount count={item.count} pending={pending} />
              </button>
              <StripNote note={item.note} count={item.count} />
              {item.tokens !== undefined && (
                <span className="fd-group-strip-tokens">
                  <TokenAmount
                    counts={item.tokens.counts}
                    costUsd={item.tokens.costUsd}
                    unknownPriceCalls={item.tokens.unknownPriceCalls ?? 0}
                    placement="below"
                  />{' '}
                  tokens
                </span>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
