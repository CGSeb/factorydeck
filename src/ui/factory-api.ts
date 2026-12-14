import type { FactoryResponse } from '../projects/types.ts';
import { defaultFetch, fetchJson, isResponse } from './api-client.ts';

export type LoadFactory = () => Promise<FactoryResponse | undefined>;

export function factoryLoader(
  fetchImpl: typeof fetch = defaultFetch,
): LoadFactory {
  return async () => {
    const body = await fetchJson(fetchImpl, '/api/projects/factory');
    return isResponse<FactoryResponse>(body) ? body : undefined;
  };
}
