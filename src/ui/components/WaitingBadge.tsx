import type { ReactElement } from 'react';
import { pillStyle } from './label-styles.ts';
import {
  type WaitingOn,
  waitingShortText,
  waitingSpokenText,
} from './waiting-on.ts';
import './controls.css';

export function WaitingBadge({
  waiting,
}: {
  waiting: WaitingOn;
}): ReactElement {
  return (
    <span
      className="fd-waiting-badge"
      data-tone="warning"
      style={{ ...pillStyle('warning'), position: 'relative' }}
    >
      <span aria-hidden="true">{waitingShortText(waiting)}</span>
      <span className="fd-visually-hidden">{waitingSpokenText(waiting)}</span>
    </span>
  );
}
