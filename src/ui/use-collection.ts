import { useEffect, useState } from 'react';
import type { CollectionResponse } from '../git-host/types.ts';
import type { LoadCollection, RefreshCollection } from './git-host-api.ts';
import { RETRY_SECONDS } from './use-factory-status.ts';

export function useCollection(
  loadCollection: LoadCollection,
  refreshCollection: RefreshCollection,
  onRefreshed: () => void,
): {
  status: CollectionResponse | undefined;
  refreshing: boolean;
  refresh: () => void;
  reread: () => void;
} {
  const [status, setStatus] = useState<CollectionResponse>();
  const [rereads, setRereads] = useState(0);
  const [refreshing, setRefreshing] = useState(false);

  useEffect(() => {
    let active = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    async function poll(): Promise<void> {
      const next = await loadCollection();
      if (!active) return;
      if (next !== undefined) setStatus(next);
      timer = setTimeout(
        () => void poll(),
        (next?.refreshSeconds ?? RETRY_SECONDS) * 1000,
      );
    }
    void poll();
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [loadCollection, rereads]);

  async function run(): Promise<void> {
    setRefreshing(true);
    const next = await refreshCollection();
    if (next !== undefined) setStatus(next);
    setRefreshing(false);
    onRefreshed();
  }

  return {
    status,
    refreshing,
    refresh: () => void run(),
    reread: () => {
      setRereads((count) => count + 1);
    },
  };
}
