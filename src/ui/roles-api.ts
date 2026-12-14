import type { RoleListResponse } from '../roles/types.ts';
import {
  browserTimeZone,
  defaultFetch,
  fetchJson,
  isResponse,
} from './api-client.ts';
import { type SkillFilters, queryOf } from './skills-api.ts';

export type LoadRoles = (
  filters: SkillFilters,
) => Promise<RoleListResponse | undefined>;

export function rolesLoader(
  fetchImpl: typeof fetch = defaultFetch,
  timeZone: () => string = browserTimeZone,
): LoadRoles {
  return async (filters) => {
    const query = queryOf(filters, timeZone());
    const body = await fetchJson(fetchImpl, `/api/roles?${query.toString()}`);
    return isResponse<RoleListResponse>(body) ? body : undefined;
  };
}
