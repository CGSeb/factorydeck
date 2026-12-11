import type { ReactElement } from 'react';
import './controls.css';

export interface ButtonLabelProps {
  label: string;
  waitingLabel: string;
  waiting: boolean;
}

export function ButtonLabel({
  label,
  waitingLabel,
  waiting,
}: ButtonLabelProps): ReactElement {
  return (
    <span
      className="fd-button-label"
      data-other={waiting ? label : waitingLabel}
    >
      <span>{waiting ? waitingLabel : label}</span>
    </span>
  );
}
