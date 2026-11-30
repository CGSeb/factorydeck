import type { ProjectOption } from '../projects/label.ts';
import type { FactoryResponse } from '../projects/types.ts';
import type { LoadFactory } from './factory-api.ts';

export function factoryResponse(
  hasSessions = true,
  projects: ProjectOption[] = [],
  bugTickets: string[] = [],
): FactoryResponse {
  return {
    status: 'ok',
    refreshSeconds: 3600,
    hasSessions,
    pendingRemoteCount: 0,
    projects,
    bugTickets,
  };
}

export function factoryLoaderOf(response: FactoryResponse): LoadFactory {
  return () => Promise.resolve(response);
}
