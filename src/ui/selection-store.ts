import { useEffect, useMemo } from 'react';
import {
  type Location,
  matchPath,
  useLocation,
  useNavigate,
} from 'react-router';
import { MILESTONE_PAGES, MILESTONE_PARAM } from './milestone-filter.ts';
import type { FactoryResponse } from '../projects/types.ts';
import { PROJECT_PARAM, projectTarget } from './project-param.ts';

export const PROJECT_KEY = 'factorydeck.project';
export const MILESTONE_KEY = 'factorydeck.milestone';

export const LIST_PAGES: readonly string[] = [
  '/',
  '/features',
  '/bugs',
  '/stats',
  '/stats/skills',
  '/stats/jobs',
  '/frictions',
  '/sessions',
  '/jobs',
  '/runners',
  '/team',
  '/projects',
  '/trackers',
  '/account/cli',
];

export interface StoredSelection {
  project: string | undefined;
  milestone: string | undefined;
}

function readStored(key: string): string | undefined {
  try {
    const value = window.localStorage.getItem(key)?.trim() ?? '';
    return value === '' ? undefined : value;
  } catch {
    return undefined;
  }
}

function writeStored(key: string, value: string | undefined): void {
  try {
    const trimmed = value?.trim() ?? '';
    if (trimmed === '') window.localStorage.removeItem(key);
    else window.localStorage.setItem(key, trimmed);
  } catch {
    return;
  }
}

export function storedSelection(): StoredSelection {
  return {
    project: readStored(PROJECT_KEY),
    milestone: readStored(MILESTONE_KEY),
  };
}

export function storeProject(project: string | undefined): void {
  writeStored(PROJECT_KEY, project);
}

export function storeMilestone(milestone: string | null): void {
  writeStored(MILESTONE_KEY, milestone ?? undefined);
}

export function forgetStoredProject(slug: string): void {
  if (readStored(PROJECT_KEY) === slug) storeProject(undefined);
}

function onPage(pages: readonly string[], pathname: string): boolean {
  return pages.some((path) => matchPath(path, pathname) !== null);
}

function withParam(search: string, name: string, value: string): string {
  const param = new URLSearchParams({ [name]: value }).toString();
  return search === '' || search === '?' ? `?${param}` : `${search}&${param}`;
}

export function restoredSearch(
  pathname: string,
  search: string,
  stored: StoredSelection,
): string | undefined {
  if (!onPage(LIST_PAGES, pathname)) return undefined;
  const params = new URLSearchParams(search);
  let next = search;
  if (stored.project !== undefined && !params.has(PROJECT_PARAM)) {
    next = withParam(next, PROJECT_PARAM, stored.project);
  }
  if (
    stored.milestone !== undefined &&
    !params.has(MILESTONE_PARAM) &&
    onPage(MILESTONE_PAGES, pathname)
  ) {
    next = withParam(next, MILESTONE_PARAM, stored.milestone);
  }
  return next === search ? undefined : next;
}

interface RestoredState {
  restoredProject: string;
}

export function restoredProjectOf(state: unknown): string | undefined {
  if (typeof state !== 'object' || state === null) return undefined;
  const { restoredProject } = state as Partial<RestoredState>;
  return typeof restoredProject === 'string' ? restoredProject : undefined;
}

export function staleStoredProject(
  projects: readonly { project: string }[],
): string | undefined {
  const stored = readStored(PROJECT_KEY);
  if (stored === undefined) return undefined;
  return projects.some(({ project }) => project === stored)
    ? undefined
    : stored;
}

function restoredLocation(location: Location): Location | undefined {
  const stored = storedSelection();
  const search = restoredSearch(location.pathname, location.search, stored);
  if (search === undefined) return undefined;
  const params = new URLSearchParams(location.search);
  const restoredProject = params.has(PROJECT_PARAM)
    ? undefined
    : stored.project;
  const state: unknown =
    restoredProject === undefined
      ? location.state
      : ({ restoredProject } satisfies RestoredState);
  return { ...location, search, state };
}

export function useStaleProjectDropped(
  status: FactoryResponse | undefined,
  project: string | undefined,
): void {
  const location = useLocation();
  const navigate = useNavigate();
  useEffect(() => {
    if (status?.status !== 'ok') return;
    const stale = staleStoredProject(status.projects);
    if (stale === undefined) return;
    forgetStoredProject(stale);
    if (project === stale && restoredProjectOf(location.state) === stale) {
      void navigate(`${projectTarget(location, undefined)}${location.hash}`, {
        replace: true,
      });
    }
  }, [status]);
}

export function useRestoredLocation(): Location {
  const location = useLocation();
  const navigate = useNavigate();
  const { key, pathname, search, hash } = location;
  const restored = useMemo(
    () => restoredLocation(location),
    [key, pathname, search, hash],
  );
  useEffect(() => {
    if (restored === undefined) return;
    void navigate(
      { pathname, search: restored.search, hash },
      { replace: true, state: restored.state as unknown },
    );
  }, [restored]);
  return restored ?? location;
}
