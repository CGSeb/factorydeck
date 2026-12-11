import type { CSSProperties } from 'react';

export type Tone = 'success' | 'danger' | 'warning' | 'info' | 'neutral';

export function pillStyle(tone: Tone): CSSProperties {
  return {
    display: 'inline-flex',
    alignItems: 'center',
    gap: '6px',
    borderRadius: 'var(--fd-radius-pill)',
    fontSize: 'var(--fd-text-xs)',
    fontWeight: 700,
    lineHeight: 1.4,
    padding: '3px 10px',
    whiteSpace: 'nowrap',
    fontVariantNumeric: 'tabular-nums',
    background: `var(--fd-${tone}-bg)`,
    color: `var(--fd-${tone})`,
  };
}

export const accentPillStyle: CSSProperties = {
  ...pillStyle('neutral'),
  background: 'var(--fd-accent-soft)',
  color: 'var(--fd-accent-ink)',
};

export function dotStyle(
  size: number,
  radius: string,
  background: string,
): CSSProperties {
  return {
    display: 'inline-block',
    flex: 'none',
    width: `${size}px`,
    height: `${size}px`,
    borderRadius: radius,
    background,
  };
}

export const tagStyle: CSSProperties = {
  display: 'inline-flex',
  alignItems: 'center',
  gap: '6px',
  fontFamily: 'var(--fd-font-body)',
  fontWeight: 500,
  color: 'var(--fd-ink)',
};
