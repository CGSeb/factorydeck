import type { ReactElement } from 'react';
import { NavLink, matchPath, useLocation, useSearchParams } from 'react-router';
import { SWITCH_OPTION, SlidingSwitch } from './components/SlidingSwitch.tsx';
import { scopeOf, statsViewHref } from './session-links.ts';
import './stats-page.css';

export const STATS_PATH = '/stats';
export const STATS_SKILLS_PATH = '/stats/skills';
export const STATS_JOBS_PATH = '/stats/jobs';

const VIEWS = [
  { label: 'Delivery', path: STATS_PATH },
  { label: 'Skills', path: STATS_SKILLS_PATH },
  { label: 'Jobs', path: STATS_JOBS_PATH },
] as const;

export function StatsViews(): ReactElement {
  const [searchParams] = useSearchParams();
  const { pathname } = useLocation();
  const scope = scopeOf(searchParams);
  return (
    <SlidingSwitch
      as="nav"
      label="Stats views"
      count={VIEWS.length}
      index={VIEWS.findIndex(
        ({ path }) => matchPath({ path, end: true }, pathname) !== null,
      )}
      tone="neutral"
    >
      {VIEWS.map(({ label, path }) => (
        <NavLink
          key={path}
          to={statsViewHref(path, scope)}
          end
          className={SWITCH_OPTION}
        >
          {label}
        </NavLink>
      ))}
    </SlidingSwitch>
  );
}
