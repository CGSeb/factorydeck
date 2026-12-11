import type { ReactElement } from 'react';
import { PERIOD_LABELS, PERIODS, type Period } from '../../overview/types.ts';
import { SWITCH_OPTION, SlidingSwitch } from './SlidingSwitch.tsx';
import './controls.css';

export { PERIOD_LABELS };

export interface PeriodPillsProps {
  value: Period;
  onChange: (period: Period) => void;
}

const LAST = 'Last ';

function PeriodLabel({ period }: { period: Period }): ReactElement {
  const label = PERIOD_LABELS[period];
  return label.startsWith(LAST) ? (
    <>
      <span className="fd-switch-wide-only">{LAST}</span>
      {label.slice(LAST.length)}
    </>
  ) : (
    <>{label}</>
  );
}

export function PeriodPills({
  value,
  onChange,
}: PeriodPillsProps): ReactElement {
  return (
    <SlidingSwitch
      label="Period"
      count={PERIODS.length}
      index={PERIODS.indexOf(value)}
      tone="accent"
    >
      {PERIODS.map((period) => (
        <button
          key={period}
          type="button"
          className={SWITCH_OPTION}
          aria-pressed={period === value}
          onClick={() => {
            if (period !== value) onChange(period);
          }}
        >
          <PeriodLabel period={period} />
        </button>
      ))}
    </SlidingSwitch>
  );
}
