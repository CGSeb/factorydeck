import { matchPath } from 'react-router';

const OPEN_UNDER_WELCOME = [
  '/team',
  '/projects',
  '/projects/:slug/*',
  '/trackers',
  '/account/cli',
  '/jobs',
  '/runners',
];

export function opensUnderWelcome(pathname: string): boolean {
  return OPEN_UNDER_WELCOME.some((path) => matchPath(path, pathname) !== null);
}
