import type { ReactElement } from 'react';
import { NavLink, useSearchParams } from 'react-router';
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
  const scope = scopeOf(searchParams);
  return (
    <nav className="fd-stats-views" aria-label="Stats views">
      {VIEWS.map(({ label, path }) => (
        <NavLink
          key={path}
          to={statsViewHref(path, scope)}
          end
          className="fd-control fd-pill"
        >
          {label}
        </NavLink>
      ))}
    </nav>
  );
}
