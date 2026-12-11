import type { ReactElement } from 'react';
import { type GroupMarker, GroupMarkerDot } from './DataTable.tsx';
import { cellStyle } from './strip-ink.ts';
import { TokenAmount } from './TokenAmount.tsx';
import type { TokenCounts } from './token-amount.ts';
import './controls.css';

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
}

export interface GroupStripProps<G extends string> {
  label: string;
  items: readonly GroupStripItem<G>[];
  value: G | null;
  onChange: (group: G | null) => void;
}

export function GroupStrip<G extends string>({
  label,
  items,
  value,
  onChange,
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
                <span className="fd-group-strip-count">{item.count}</span>
              </button>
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
