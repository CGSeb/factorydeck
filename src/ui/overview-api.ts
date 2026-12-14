import type { OverviewResponse, Period } from '../overview/types.ts';
import {
  browserTimeZone,
  defaultFetch,
  fetchJson,
  isResponse,
} from './api-client.ts';

export { UNREACHABLE_MESSAGE } from './api-client.ts';

export type LoadOverview = (
  period: Period,
  project?: string,
) => Promise<OverviewResponse | undefined>;

export function overviewLoader(
  fetchImpl: typeof fetch = defaultFetch,
  timeZone: () => string = browserTimeZone,
): LoadOverview {
  return async (period, project) => {
    const query = new URLSearchParams({ period, tz: timeZone() });
    if (project !== undefined) query.set('project', project);
    const body = await fetchJson(
      fetchImpl,
      `/api/overview?${query.toString()}`,
    );
    return isResponse<OverviewResponse>(body) ? body : undefined;
  };
}
