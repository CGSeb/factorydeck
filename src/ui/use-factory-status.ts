import { useEffect, useState } from 'react';
import type { FactoryResponse } from '../projects/types.ts';
import { forgetBugTickets } from './bug-tickets-state.ts';
import type { LoadFactory } from './factory-api.ts';

export const RETRY_SECONDS = 10;

export function useFactoryStatus(loadFactory: LoadFactory): {
  status: FactoryResponse | undefined;
  forget: (slug: string) => void;
  refetch: () => void;
  reload: () => void;
  version: number;
  loads: number;
} {
  const [status, setStatus] = useState<FactoryResponse>();
  const [version, setVersion] = useState(0);
  const [loads, setLoads] = useState(0);

  useEffect(() => {
    let active = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    async function refresh(): Promise<void> {
      const next = await loadFactory();
      if (!active) return;
      if (next !== undefined) setStatus(next);
      timer = setTimeout(
        () => void refresh(),
        (next?.refreshSeconds ?? RETRY_SECONDS) * 1000,
      );
    }
    void refresh();
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [loadFactory, version, loads]);

  function reload(): void {
    setVersion((current) => current + 1);
  }

  function forget(slug: string): void {
    forgetBugTickets(slug);
    setStatus((current) =>
      current?.status === 'ok'
        ? {
            ...current,
            projects: current.projects.filter((row) => row.project !== slug),
            bugTickets: current.bugTickets.filter((row) => row !== slug),
          }
        : current,
    );
    refetch();
  }

  function refetch(): void {
    setLoads((current) => current + 1);
  }

  return { status, forget, refetch, reload, version, loads };
}
