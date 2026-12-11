import type { CSSProperties, ReactElement, ReactNode } from 'react';
import { staggerStyle } from '../design/motion.ts';
import { barPercent } from './chart-math.ts';
import { GROW_CLASS, resizing } from './chart-motion.ts';

export interface MeterProps {
  value: number;
  max: number;
  color: string;
  row?: number;
  amountWidth?: string;
  children?: ReactNode;
}

const meter: CSSProperties = {
  display: 'flex',
  alignItems: 'center',
  gap: 'var(--fd-space-3)',
  minWidth: 0,
};

const track: CSSProperties = {
  flex: '1 1 0px',
  minWidth: '48px',
  height: '10px',
  borderRadius: 'var(--fd-radius-pill)',
  background: 'var(--fd-line)',
  overflow: 'hidden',
};

const amount: CSSProperties = {
  flex: 'none',
  textAlign: 'right',
  fontWeight: 700,
  fontVariantNumeric: 'tabular-nums',
};

export function Meter({
  value,
  max,
  color,
  row = 0,
  amountWidth = '48px',
  children,
}: MeterProps): ReactElement {
  const percent = barPercent(value, max);
  return (
    <div style={meter}>
      <div aria-hidden="true" data-meter-track="" style={track}>
        {percent > 0 ? (
          <div
            data-meter-bar=""
            className={GROW_CLASS}
            style={{
              ...staggerStyle(row),
              width: `${String(percent)}%`,
              height: '100%',
              borderRadius: 'var(--fd-radius-pill)',
              background: color,
              transition: resizing('width'),
            }}
          />
        ) : null}
      </div>
      {children === undefined ? null : (
        <span style={{ ...amount, minWidth: amountWidth }}>{children}</span>
      )}
    </div>
  );
}
