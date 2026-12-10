import type { CSSProperties } from 'react';

export const STAGGERED_ROWS = 8;

export const REDUCED_MOTION_QUERY = '(prefers-reduced-motion: reduce)';

export function staggerStyle(index: number): CSSProperties {
  const step = Number.isNaN(index)
    ? 0
    : Math.min(Math.max(Math.floor(index), 0), STAGGERED_ROWS);
  return { animationDelay: `calc(${step} * var(--fd-motion-stagger))` };
}

export function prefersReducedMotion(): boolean {
  return (
    typeof window.matchMedia === 'function' &&
    window.matchMedia(REDUCED_MOTION_QUERY).matches
  );
}
