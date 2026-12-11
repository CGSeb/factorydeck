import type { ReactElement } from 'react';
import type { TokenCounts } from '../overview/types.ts';
import type { ThreadTokens } from '../sessions/types.ts';
import { visuallyHidden } from './components/chart-math.ts';
import { TokenAmount } from './components/TokenAmount.tsx';
import {
  MAIN_THREAD_COLOR,
  MAIN_THREAD_LABEL,
  SUB_AGENTS_COLOR,
  SUB_AGENTS_LABEL,
  threadAccessibleText,
  threadParts,
  threadTooltip,
} from './thread-tokens.ts';
import './sessions.css';

export interface ThreadTokensCellProps {
  counts: TokenCounts;
  costUsd: number | null;
  threadTokens: ThreadTokens;
}

export function ThreadTokensCell({
  counts,
  costUsd,
  threadTokens,
}: ThreadTokensCellProps): ReactElement {
  const parts = threadParts(threadTokens);
  return (
    <span className="fd-thread-cell">
      <TokenAmount counts={counts} costUsd={costUsd} />
      {parts.length > 0 && (
        <>
          <span
            aria-hidden="true"
            className="fd-thread-bar"
            title={threadTooltip(threadTokens)}
          >
            {parts.map((part) => (
              <span
                key={part.key}
                data-thread-part={part.key}
                className="fd-thread-part"
                style={{
                  width: `${String(part.percent)}%`,
                  background: part.color,
                }}
              />
            ))}
          </span>
          <span style={visuallyHidden}>
            {threadAccessibleText(threadTokens)}
          </span>
        </>
      )}
    </span>
  );
}

const LEGEND = [
  { label: MAIN_THREAD_LABEL, color: MAIN_THREAD_COLOR },
  { label: SUB_AGENTS_LABEL, color: SUB_AGENTS_COLOR },
];

export function ThreadLegend(): ReactElement {
  return (
    <ul className="fd-thread-legend">
      {LEGEND.map(({ label, color }) => (
        <li key={label} className="fd-thread-legend-item">
          <span
            aria-hidden="true"
            className="fd-thread-swatch"
            style={{ background: color }}
          />
          {label}
        </li>
      ))}
    </ul>
  );
}
