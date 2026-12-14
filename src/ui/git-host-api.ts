import type { CollectionResponse } from '../git-host/types.ts';
import {
  OFFLINE,
  defaultFetch,
  fetchJson,
  isResponse,
  send,
} from './api-client.ts';

export type LoadCollection = () => Promise<CollectionResponse | undefined>;

export type RefreshCollection = () => Promise<CollectionResponse | undefined>;

export function collectionLoader(
  fetchImpl: typeof fetch = defaultFetch,
): LoadCollection {
  return async () => {
    const body = await fetchJson(fetchImpl, '/api/git-host');
    return isResponse<CollectionResponse>(body) ? body : undefined;
  };
}

export function collectionRefresher(
  fetchImpl: typeof fetch = defaultFetch,
): RefreshCollection {
  return async () => {
    const reply = await send(fetchImpl, '/api/git-host/refresh', {
      method: 'POST',
    });
    if (reply === OFFLINE) return undefined;
    return isResponse<CollectionResponse>(reply.body) ? reply.body : undefined;
  };
}
