import './charts.css';

export const GROW_CLASS = 'fd-grow';
export const GROW_UP_CLASS = 'fd-grow-up';

const APPEAR = 'var(--fd-motion-appear) var(--fd-ease-appear)';

export const HOVER_FADE = 'opacity var(--fd-motion-press) var(--fd-ease)';

/** Opacity of the marks of a chart that are not hovered while another one is. */
export const DIMMED_OPACITY = 0.45;

export function resizing(...properties: readonly string[]): string {
  return properties.map((property) => `${property} ${APPEAR}`).join(', ');
}

export function hoverAndResize(...properties: readonly string[]): string {
  return [HOVER_FADE, resizing(...properties)].join(', ');
}

export function labelKeys(labels: readonly string[]): string[] {
  const used = new Set<string>();
  return labels.map((label) => {
    let key = label;
    for (let rank = 2; used.has(key); rank += 1) {
      key = `${label} #${String(rank)}`;
    }
    used.add(key);
    return key;
  });
}
