import type {
  FullOutputResponse,
  OccurrenceTable,
  OccurrencesResponse,
} from '../frictions/occurrence-types.ts';
import { type FrictionFilters, frictionsQuery } from './frictions-api.ts';
import {
  OFFLINE,
  browserTimeZone,
  defaultFetch,
  fetchJson,
  isResponse,
  send,
} from './api-client.ts';

export interface OccurrenceRequest {
  filters: FrictionFilters;
  table: OccurrenceTable;
  row: string;
}

export type LoadOccurrences = (
  request: OccurrenceRequest,
) => Promise<OccurrencesResponse | undefined>;

export type LoadOutput = (
  id: number,
) => Promise<FullOutputResponse | undefined>;

const NOT_FOUND = 404;

export function outputUrl(id: number): string {
  return `/api/frictions/${String(id)}/output`;
}

export function outputLoader(
  fetchImpl: typeof fetch = defaultFetch,
): LoadOutput {
  return async (id) => {
    const reply = await send(fetchImpl, outputUrl(id));
    if (reply === OFFLINE) return undefined;
    if (reply.status === NOT_FOUND) return { status: 'ok', gone: true };
    return isResponse<FullOutputResponse>(reply.body) ? reply.body : undefined;
  };
}

export function occurrencesUrl(
  { filters, table, row }: OccurrenceRequest,
  timeZone: string,
): string {
  const query = frictionsQuery(filters, timeZone);
  query.set('table', table);
  query.set('row', row);
  return `/api/frictions/occurrences?${query.toString()}`;
}

export function occurrencesLoader(
  fetchImpl: typeof fetch = defaultFetch,
  timeZone: () => string = browserTimeZone,
): LoadOccurrences {
  return async (request) => {
    const body = await fetchJson(
      fetchImpl,
      occurrencesUrl(request, timeZone()),
    );
    return isResponse<OccurrencesResponse>(body) ? body : undefined;
  };
}
