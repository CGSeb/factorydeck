import './charts.css';

export const GROW_CLASS = 'fd-grow';
export const GROW_UP_CLASS = 'fd-grow-up';

const APPEAR = 'var(--fd-motion-appear) var(--fd-ease-appear)';

export const HOVER_FADE = 'opacity var(--fd-motion-press) var(--fd-ease)';

export function resizing(...properties: readonly string[]): string {
  return properties.map((property) => `${property} ${APPEAR}`).join(', ');
}

export function hoverAndResize(...properties: readonly string[]): string {
  return [HOVER_FADE, resizing(...properties)].join(', ');
}

export function labelKeys(labels: readonly string[]): string[] {
  const seen = new Map<string, number>();
  return labels.map((label) => {
    const rank = seen.get(label) ?? 0;
    seen.set(label, rank + 1);
    return rank === 0 ? label : `${label} #${String(rank + 1)}`;
  });
}
