import { type ReactElement, createElement } from 'react';
import { Navigate, Route, useLocation } from 'react-router';
import { STATS_PATH } from './StatsViews.tsx';

type Target = (pathname: string) => string;

function MovedTo({ path }: { path: Target }): ReactElement {
  const { pathname, search, hash } = useLocation();
  return createElement(Navigate, {
    to: `${path(pathname)}${search}${hash}`,
    replace: true,
  });
}

const toStats: Target = () => STATS_PATH;
const underStats: Target = (pathname) => `${STATS_PATH}${pathname}`;

function moved(path: string, target: Target): ReactElement {
  return createElement(Route, {
    key: path,
    path,
    element: createElement(MovedTo, { path: target }),
  });
}

export const MOVED_PAGES: ReactElement[] = [
  moved('roles', toStats),
  moved('skills', underStats),
  moved('skills/*', underStats),
];
