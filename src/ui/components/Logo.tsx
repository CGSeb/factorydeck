import type { ReactElement } from 'react';

/** The FactoryDeck mark: a sawtooth factory roof whose three teeth are the bars of a rising chart. Decorative, so a label must sit next to it. */
export function Logo(): ReactElement {
  return (
    <svg
      className="fd-logo"
      viewBox="0 0 32 32"
      aria-hidden="true"
      focusable="false"
    >
      <rect
        x="1"
        y="1"
        width="30"
        height="30"
        rx="7"
        fill="var(--fd-logo-tile)"
      />
      <path
        transform="translate(4 4) scale(0.75)"
        d="M4 27V16l7.2 3.6V27zM12.8 27V11.4l6.4 3.2V27zM20.8 27V6.4l7.2 3.6V27z"
        fill="var(--fd-logo-mark)"
      />
    </svg>
  );
}
