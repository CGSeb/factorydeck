import { useState } from 'react';

/** What one column of a column chart needs to know about the hovered column. */
export interface ColumnHover {
  hovered: boolean;
  dimmed: boolean;
  onHover: (on: boolean) => void;
}

/**
 * The hovered column after the pointer enters (`on`) or leaves a column.
 * Leaving a column that is no longer the hovered one keeps the current one,
 * since the next column's enter can come before the previous one's leave.
 */
export function nextHovered(
  current: number | null,
  index: number,
  on: boolean,
): number | null {
  if (on) return index;
  return current === index ? null : current;
}

/** The hovered column of a column chart, as the hover state of each column. */
export function useColumnHover(): (index: number) => ColumnHover {
  const [hovered, setHovered] = useState<number | null>(null);
  return (index) => ({
    hovered: hovered === index,
    dimmed: hovered !== null && hovered !== index,
    onHover: (on) => {
      setHovered((current) => nextHovered(current, index, on));
    },
  });
}
