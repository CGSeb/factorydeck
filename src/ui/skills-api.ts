import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router';
import { noteAnswer, useTableRise } from './components/table-rise.ts';
import { projectOf } from './project-param.ts';
import { DEFAULT_PERIOD, type Period, isPeriod } from '../overview/types.ts';
import type { SkillListResponse, SkillResponse } from '../skills/types.ts';

export interface SkillFilters {
  period: Period;
  project: string | undefined;
}

export type LoadSkills = (
  filters: SkillFilters,
) => Promise<SkillListResponse | undefined>;

export type LoadSkill = (
  skill: string,
  filters: SkillFilters,
) => Promise<SkillResponse | undefined>;

const RETRY_SECONDS = 10;

export function browserTimeZone(): string {
  return Intl.DateTimeFormat().resolvedOptions().timeZone;
}

export function isResponse<T>(body: unknown): body is T {
  return (
    typeof body === 'object' &&
    body !== null &&
    'status' in body &&
    (body.status === 'ok' || body.status === 'unreachable')
  );
}

export async function fetchJson(
  fetchImpl: typeof fetch,
  url: string,
): Promise<unknown> {
  try {
    const response = await fetchImpl(url);
    const body: unknown = await response.json();
    return body;
  } catch {
    return undefined;
  }
}

export function queryOf(
  { period, project }: SkillFilters,
  timeZone: string,
): URLSearchParams {
  const query = new URLSearchParams({ period, tz: timeZone });
  if (project !== undefined) query.set('project', project);
  return query;
}

export function skillsLoader(
  fetchImpl: typeof fetch = (...args) => fetch(...args),
  timeZone: () => string = browserTimeZone,
): LoadSkills {
  return async (filters) => {
    const query = queryOf(filters, timeZone());
    const body = await fetchJson(fetchImpl, `/api/skills?${query.toString()}`);
    return isResponse<SkillListResponse>(body) ? body : undefined;
  };
}

export function skillLoader(
  fetchImpl: typeof fetch = (...args) => fetch(...args),
  timeZone: () => string = browserTimeZone,
): LoadSkill {
  return async (skill, filters) => {
    const query = queryOf(filters, timeZone());
    const body = await fetchJson(
      fetchImpl,
      `/api/skills/${encodeURIComponent(skill)}?${query.toString()}`,
    );
    return isResponse<SkillResponse>(body) ? body : undefined;
  };
}

export function skillPath(skill: string, search = ''): string {
  return `/stats/skills/${encodeURIComponent(skill)}${search}`;
}

export function useSkillFilters(
  keep: readonly string[] = [],
): [SkillFilters, (next: SkillFilters) => void, string] {
  const [searchParams, setSearchParams] = useSearchParams();
  const period = searchParams.get('period');
  const filters: SkillFilters = {
    period: isPeriod(period) ? period : DEFAULT_PERIOD,
    project: projectOf(searchParams),
  };
  const paramsOf = (next: SkillFilters): URLSearchParams => {
    const params = new URLSearchParams({ period: next.period });
    if (next.project !== undefined) params.set('project', next.project);
    for (const name of keep) {
      const value = searchParams.get(name);
      if (value !== null) params.set(name, value);
    }
    return params;
  };
  return [
    filters,
    (next) => setSearchParams(paramsOf(next)),
    `?${paramsOf(filters).toString()}`,
  ];
}

/**
 * Loads `key` and reloads it every `refreshSeconds`. While a new key loads,
 * the last response loaded under the same `scope` stays on screen, so a
 * filter or period change never empties the page and makes it jump. `scope`
 * names what the data is about: a constant for a list page, the item's
 * identity for a detail page, so another item's data is never shown.
 */
export function useRefreshing<T extends { refreshSeconds: number }>(
  key: string,
  load: () => Promise<T | undefined>,
  scope: string,
  goOn?: (response: T) => boolean,
): T | undefined {
  return useRefreshingState(key, load, scope, { goOn }).response;
}

export interface RefreshingOptions<T> {
  goOn?: ((response: T) => boolean) | undefined;
  counter?: string | number | undefined;
}

export interface RefreshingState<T> {
  response: T | undefined;
  reloading: boolean;
  previous?: T | undefined;
}

export function useRefreshingState<T extends { refreshSeconds: number }>(
  choice: string,
  load: () => Promise<T | undefined>,
  scope: string,
  { goOn, counter }: RefreshingOptions<T> = {},
): RefreshingState<T> {
  const key =
    counter === undefined ? choice : JSON.stringify([choice, counter]);
  const rise = useTableRise();
  const [loaded, setLoaded] = useState<{
    key: string;
    choice: string;
    scope: string;
    response: T;
    previous: T | undefined;
  }>();

  useEffect(() => {
    let active = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let gap = false;
    async function refresh(): Promise<void> {
      const next = await load();
      if (!active) return;
      if (next === undefined) {
        gap = true;
      } else {
        noteAnswer(rise, next);
        const after = gap;
        gap = false;
        setLoaded((last) => ({
          key,
          choice,
          scope,
          response: next,
          previous: last?.key === key && !after ? last.response : undefined,
        }));
      }
      if (next !== undefined && goOn?.(next) === false) return;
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
  }, [key]);

  if (loaded === undefined) return { response: undefined, reloading: false };
  if (loaded.key === key)
    return {
      response: loaded.response,
      reloading: false,
      previous: loaded.previous,
    };
  if (loaded.scope !== scope) return { response: undefined, reloading: false };
  return { response: loaded.response, reloading: loaded.choice !== choice };
}

export function anyReloading(
  ...states: readonly { reloading: boolean }[]
): boolean {
  return states.some(({ reloading }) => reloading);
}
