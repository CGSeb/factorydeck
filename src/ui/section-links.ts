import { matchPath } from 'react-router';
import type { IconName } from './components/Icon.tsx';
import type { SidebarBadge, SidebarLink } from './components/Sidebar.tsx';
import { withProject } from './project-param.ts';
import type { SidebarCounts } from './sidebar-api.ts';

const OVERVIEW_PATH = '/';
const BUGS_PATH = '/bugs';
const FEATURES_PATH = '/features';
const JOBS_PATH = '/jobs';
const TEAM_PATH = '/team';
const PROJECTS_PATH = '/projects';
const TRACKERS_PATH = '/trackers';

const WORK = 'work';
const INSIGHT = 'insight';
const RUNS = 'runs';
const ADMIN = 'admin';

const SECTIONS: readonly {
  path: string;
  label: string;
  icon: IconName;
  group: string;
}[] = [
  { path: OVERVIEW_PATH, label: 'Overview', icon: 'overview', group: WORK },
  { path: FEATURES_PATH, label: 'Features', icon: 'features', group: WORK },
  { path: BUGS_PATH, label: 'Bugs', icon: 'bugs', group: WORK },
  { path: '/stats', label: 'Stats', icon: 'stats', group: INSIGHT },
  { path: '/frictions', label: 'Frictions', icon: 'frictions', group: INSIGHT },
  { path: '/sessions', label: 'Sessions', icon: 'sessions', group: INSIGHT },
  { path: JOBS_PATH, label: 'Jobs', icon: 'jobs', group: RUNS },
  { path: '/runners', label: 'Runners', icon: 'runners', group: RUNS },
];

export function hasBugTickets(
  bugTickets: readonly string[],
  project: string | undefined,
): boolean {
  return project === undefined
    ? bugTickets.length > 0
    : bugTickets.includes(project);
}

function countBadge(
  path: string,
  { ready, running, yourMove }: SidebarCounts,
): SidebarBadge | undefined {
  if (path === OVERVIEW_PATH && yourMove !== undefined) {
    return { count: yourMove, tone: 'warning', unit: 'waiting for you' };
  }
  if (path === JOBS_PATH && running !== undefined) {
    return { count: running, tone: 'neutral', unit: 'running' };
  }
  if (ready === undefined) return undefined;
  if (path === FEATURES_PATH) return { count: ready.feature, tone: 'neutral' };
  if (path === BUGS_PATH) return { count: ready.bug, tone: 'danger' };
  return undefined;
}

export function sectionLinks(
  pathname: string,
  project: string | undefined,
  bugs: boolean,
  counts: SidebarCounts = {},
): SidebarLink[] {
  return SECTIONS.filter(({ path }) => bugs || path !== BUGS_PATH).map(
    ({ path, label, icon, group }) => ({
      label,
      icon,
      group,
      href: withProject(path, project),
      current:
        matchPath({ path, end: path === OVERVIEW_PATH }, pathname) !== null,
      badge: countBadge(path, counts),
    }),
  );
}

export function teamLink(
  pathname: string,
  project: string | undefined,
): SidebarLink {
  return {
    label: 'Team',
    icon: 'team',
    href: withProject(TEAM_PATH, project),
    current: matchPath({ path: TEAM_PATH, end: false }, pathname) !== null,
    badge: undefined,
    group: ADMIN,
  };
}

export function projectsLink(
  pathname: string,
  project: string | undefined,
): SidebarLink {
  return {
    label: 'Projects',
    icon: 'project',
    href: withProject(PROJECTS_PATH, project),
    current: matchPath({ path: PROJECTS_PATH, end: false }, pathname) !== null,
    badge: undefined,
    group: ADMIN,
  };
}

export function trackersLink(
  pathname: string,
  project: string | undefined,
): SidebarLink {
  return {
    label: 'Issue trackers',
    icon: 'ticket',
    href: withProject(TRACKERS_PATH, project),
    current: matchPath({ path: TRACKERS_PATH, end: false }, pathname) !== null,
    badge: undefined,
    group: ADMIN,
  };
}

export function managerLinks(
  manager: boolean,
  pathname: string,
  project: string | undefined,
): SidebarLink[] {
  return manager
    ? [
        teamLink(pathname, project),
        projectsLink(pathname, project),
        trackersLink(pathname, project),
      ]
    : [];
}
