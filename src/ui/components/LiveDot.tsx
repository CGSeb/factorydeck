import type { ReactElement } from 'react';
import { dotStyle } from './label-styles.ts';

export function LiveDot({
  color = 'currentcolor',
}: {
  color?: string;
}): ReactElement {
  return (
    <span
      aria-hidden="true"
      className="fd-pulse fd-live-dot"
      style={dotStyle(7, '50%', color)}
    />
  );
}
