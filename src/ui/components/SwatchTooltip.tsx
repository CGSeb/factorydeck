import type { ReactElement } from 'react';
import {
  type TooltipAnchor,
  chartTooltip,
  chartTooltipLabel,
  chartTooltipValue,
} from './chart-tooltip.ts';

export interface SwatchTooltipProps {
  anchor: TooltipAnchor;
  label: string;
  color: string;
  value: string;
}

/** A fixed tooltip above a horizontal bar: the mark's colour and label, then its value. */
export function SwatchTooltip({
  anchor,
  label,
  color,
  value,
}: SwatchTooltipProps): ReactElement {
  return (
    <span
      data-tooltip=""
      aria-hidden="true"
      style={{
        ...chartTooltip,
        position: 'fixed',
        left: anchor.x,
        top: anchor.top,
        transform: 'translate(-50%, calc(-100% - var(--fd-space-2)))',
      }}
    >
      <span
        style={{
          ...chartTooltipLabel,
          display: 'flex',
          alignItems: 'center',
          gap: 'var(--fd-space-2)',
        }}
      >
        <span
          style={{
            width: '8px',
            height: '8px',
            borderRadius: '50%',
            background: color,
          }}
        />
        {label}
      </span>
      <span style={chartTooltipValue}>{value}</span>
    </span>
  );
}
