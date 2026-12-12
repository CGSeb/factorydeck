import type {
  AutonomyResponse,
  FlowResponse,
  QualityResponse,
  WaitingResponse,
} from '../stats/types.ts';
import {
  type RefreshingState,
  type SkillFilters,
  useRefreshingState,
} from './skills-api.ts';
import type {
  LoadAutonomy,
  LoadFlow,
  LoadQuality,
  LoadWaiting,
} from './stats-api.ts';
import type { Block } from './TokensDialog.tsx';

export const OVERVIEW_SCOPE = 'overview';

export interface HealthLoaders {
  loadAutonomy: LoadAutonomy;
  loadQuality: LoadQuality;
  loadFlow: LoadFlow;
  loadWaiting: LoadWaiting;
}

export function blockOf<T>(
  response: { status: string } | undefined,
  value: T | undefined,
): Block<T> {
  if (value !== undefined) return value;
  return response === undefined ? 'loading' : 'unreachable';
}

export interface HealthData {
  autonomy: RefreshingState<AutonomyResponse>;
  quality: RefreshingState<QualityResponse>;
  flow: RefreshingState<FlowResponse>;
  waiting: RefreshingState<WaitingResponse>;
}

export function useHealthData(
  { loadAutonomy, loadQuality, loadFlow, loadWaiting }: HealthLoaders,
  filters: SkillFilters,
): HealthData {
  const key = JSON.stringify(filters);
  return {
    autonomy: useRefreshingState(
      key,
      () => loadAutonomy(filters),
      OVERVIEW_SCOPE,
    ),
    quality: useRefreshingState(
      key,
      () => loadQuality(filters),
      OVERVIEW_SCOPE,
    ),
    flow: useRefreshingState(key, () => loadFlow(filters), OVERVIEW_SCOPE),
    waiting: useRefreshingState(
      filters.project ?? '',
      () => loadWaiting(filters.project),
      OVERVIEW_SCOPE,
    ),
  };
}
