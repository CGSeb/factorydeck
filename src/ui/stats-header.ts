import { type ReactNode, useLayoutEffect } from 'react';
import { useOutletContext } from 'react-router';

export interface StatsHeader {
  summary: string | undefined;
  pending: boolean;
  controls?: ReactNode;
}

export type SetStatsHeader = (header: StatsHeader) => void;

export const NO_STATS_HEADER: StatsHeader = {
  summary: undefined,
  pending: true,
};

export function useStatsHeader(header: StatsHeader): void {
  const setHeader = useOutletContext<SetStatsHeader | undefined>();
  useLayoutEffect(() => {
    setHeader?.(header);
  });
}
