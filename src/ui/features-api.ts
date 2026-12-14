import type {
  FeatureListResponse,
  FeatureResponse,
} from '../features/types.ts';
import type { IssueKind, ListKind } from '../git-host/kind.ts';
import { browserTimeZone, defaultFetch, fetchJson } from './api-client.ts';
import { type SkillFilters, queryOf } from './skills-api.ts';

export type LoadFeatures = (
  filters: SkillFilters,
  kind?: ListKind | null,
  milestone?: string | null,
) => Promise<FeatureListResponse | undefined>;

export type LoadFeature = (
  key: { project: string; reference: string },
  filters: SkillFilters,
  version?: number,
) => Promise<FeatureResponse | undefined>;

function hasStatus(body: unknown, statuses: readonly string[]): boolean {
  return (
    typeof body === 'object' &&
    body !== null &&
    'status' in body &&
    typeof body.status === 'string' &&
    statuses.includes(body.status)
  );
}

function isListResponse(body: unknown): body is FeatureListResponse {
  return hasStatus(body, ['ok', 'unreachable']);
}

function isFeatureResponse(body: unknown): body is FeatureResponse {
  return hasStatus(body, ['ok', 'not-found', 'invalid-version', 'unreachable']);
}

export function featuresLoader(
  fetchImpl: typeof fetch = defaultFetch,
  timeZone: () => string = browserTimeZone,
): LoadFeatures {
  return async (filters, kind = null, milestone = null) => {
    const query = queryOf(filters, timeZone());
    if (kind !== null) query.set('kind', kind);
    if (milestone !== null) query.set('milestone', milestone);
    const body = await fetchJson(
      fetchImpl,
      `/api/features?${query.toString()}`,
    );
    return isListResponse(body) ? body : undefined;
  };
}

export async function loadKindList(
  load: LoadFeatures,
  filters: SkillFilters,
  kind: IssueKind | null,
  milestone: string | null = null,
): Promise<FeatureListResponse | undefined> {
  const response = await load(filters, kind, milestone);
  if (kind === null || response?.status !== 'ok' || response.list.bugTickets) {
    return response;
  }
  return load(filters, null, milestone);
}

export function featureLoader(
  fetchImpl: typeof fetch = defaultFetch,
  timeZone: () => string = browserTimeZone,
): LoadFeature {
  return async ({ project, reference }, { period }, version) => {
    const query = queryOf({ period, project }, timeZone());
    if (version !== undefined) query.set('version', String(version));
    const body = await fetchJson(
      fetchImpl,
      `/api/features/${encodeURIComponent(reference)}?${query.toString()}`,
    );
    return isFeatureResponse(body) ? body : undefined;
  };
}

export function issuePageBase(kind: IssueKind | null | undefined): string {
  return kind === 'bug' ? '/bugs' : '/features';
}

export function featurePath(
  {
    project,
    reference,
    kind,
  }: {
    project: string;
    reference: string;
    kind?: IssueKind | null | undefined;
  },
  { period }: Pick<SkillFilters, 'period'>,
): string {
  const params = new URLSearchParams({ project, period });
  return `${issuePageBase(kind)}/${encodeURIComponent(reference)}?${params.toString()}`;
}

function listPath(base: string, filters: SkillFilters): string {
  const params = new URLSearchParams({ period: filters.period });
  if (filters.project !== undefined) params.set('project', filters.project);
  return `${base}?${params.toString()}`;
}

export function featuresPath(filters: SkillFilters): string {
  return listPath('/features', filters);
}

export function bugsPath(filters: SkillFilters): string {
  return listPath('/bugs', filters);
}
