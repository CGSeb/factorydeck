import { type ReactNode, useLayoutEffect } from 'react';
import { useOutletContext } from 'react-router';

export interface StatsHeader {
  summary: string | undefined;
  pending: boolean;
  reloading?: boolean;
  controls?: ReactNode;
  below?: ReactNode;
}

export type SetStatsHeader = (header: StatsHeader) => void;

export const NO_STATS_HEADER: StatsHeader = {
  summary: undefined,
  pending: true,
};

/**
 * The header to show once a view sends `next`: a view still loading keeps the summary already on screen,
 * so switching views does not empty the summary line and reflow the header.
 */
export function nextStatsHeader(
  shown: StatsHeader,
  next: StatsHeader,
): StatsHeader {
  if (!next.pending || next.summary !== undefined) return next;
  return { ...next, summary: shown.summary };
}

export function useStatsHeader(header: StatsHeader): void {
  const setHeader = useOutletContext<SetStatsHeader | undefined>();
  useLayoutEffect(() => {
    setHeader?.(header);
  });
}
