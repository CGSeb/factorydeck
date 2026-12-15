import {
  type Dispatch,
  type SetStateAction,
  createContext,
  useContext,
  useEffect,
  useState,
} from 'react';
import { matchPath, useLocation } from 'react-router';
import type { WorkItemIssue } from '../git-host/types.ts';
import { displayReference, parseReference } from '../issues/reference.ts';
import { CLI_CONNECTIONS_TITLE } from './cli-connections-view.ts';
import { JOBS_TITLE } from './jobs-view.ts';
import { RUNNERS_TITLE } from './runners-view.ts';
import { TRACKERS_TITLE } from './trackers-view.ts';

export const APP_TITLE = 'FactoryDeck';

const SEPARATOR = ' · ';

export interface TabItem {
  path: string;
  name: string;
}

type Params = Record<string, string | undefined>;

function decoded(value: string | undefined): string {
  try {
    return decodeURIComponent(value ?? '');
  } catch {
    return value ?? '';
  }
}

function referenceTitle(value: string | undefined): string {
  const reference = parseReference(value ?? '');
  return reference === null ? `#${value ?? ''}` : displayReference(reference);
}

const PAGE_NAMES: readonly (readonly [string, (params: Params) => string])[] = [
  ['/', () => 'Overview'],
  ['/features', () => 'Features'],
  ['/features/:reference', (params) => referenceTitle(params['reference'])],
  ['/bugs', () => 'Bugs'],
  ['/bugs/:reference', (params) => referenceTitle(params['reference'])],
  ['/stats', () => 'Stats'],
  ['/stats/skills', () => 'Stats: Skills'],
  ['/stats/jobs', () => 'Stats: Jobs'],
  ['/stats/skills/:name', (params) => decoded(params['name'])],
  ['/frictions', () => 'Frictions'],
  ['/sessions', () => 'Sessions'],
  ['/sessions/:id', () => 'Session'],
  ['/jobs', () => JOBS_TITLE],
  ['/jobs/:id', () => 'Job'],
  ['/runners', () => RUNNERS_TITLE],
  ['/team', () => 'Team'],
  ['/projects', () => 'Projects'],
  ['/projects/:slug/*', (params) => decoded(params['slug'])],
  ['/trackers', () => TRACKERS_TITLE],
  ['/account/cli', () => CLI_CONNECTIONS_TITLE],
];

export function pathTitle(pathname: string): string | undefined {
  for (const [pattern, name] of PAGE_NAMES) {
    const match = matchPath(pattern, pathname);
    if (match !== null) return name(match.params);
  }
  return undefined;
}

export function tabTitle(name: string | undefined): string {
  return name === undefined || name === ''
    ? APP_TITLE
    : `${name}${SEPARATOR}${APP_TITLE}`;
}

export function screenTitle(heading: string): string {
  return heading.includes(APP_TITLE) ? heading : tabTitle(heading);
}

export function issueTabName(
  reference: string,
  title: string | null | undefined,
): string | undefined {
  const trimmed = title?.trim() ?? '';
  return trimmed === ''
    ? undefined
    : `${displayReference(reference)} ${trimmed}`;
}

export function useDocumentTitle(title: string): void {
  useEffect(() => {
    document.title = title;
    return () => {
      document.title = APP_TITLE;
    };
  }, [title]);
}

export const TabItemContext = createContext<
  Dispatch<SetStateAction<TabItem | undefined>> | undefined
>(undefined);

export function useTabItem(name: string | undefined): void {
  const report = useContext(TabItemContext);
  const { pathname } = useLocation();
  useEffect(() => {
    if (report === undefined || name === undefined) return undefined;
    const item: TabItem = { path: pathname, name };
    report(item);
    return () => {
      report((current) => (current === item ? undefined : current));
    };
  }, [report, pathname, name]);
}

export function useLayoutTabTitle(
  pathname: string,
  welcomed: boolean,
): Dispatch<SetStateAction<TabItem | undefined>> {
  const [item, setItem] = useState<TabItem>();
  const name =
    !welcomed && item?.path === pathname ? item.name : pathTitle(pathname);
  useDocumentTitle(tabTitle(name));
  return setItem;
}

export function useIssueTabItem(reference: string, issue: WorkItemIssue): void {
  useTabItem(
    issueTabName(reference, issue.status === 'found' ? issue.title : null),
  );
}
