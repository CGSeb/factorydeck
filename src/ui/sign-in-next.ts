import { withoutTrailing } from '../text/trailing.ts';

export const SIGN_IN_PATH = '/sign-in';

const CLOSED_PATHS = new Set([SIGN_IN_PATH, '/setup']);
const CLOSED_PREFIXES = ['/api/', '/invite/', '/reset/'];

function rawPathOf(value: string): string {
  const end = value.search(/[?#]/);
  return (end === -1 ? value : value.slice(0, end)).toLowerCase();
}

function pathOf(value: string): string {
  const path = rawPathOf(value);
  return path.length > 1 ? withoutTrailing(path, '/') : path;
}

export function safeNext(value: string | null | undefined): string {
  if (
    value === null ||
    value === undefined ||
    !value.startsWith('/') ||
    value.startsWith('//') ||
    value.includes('\\')
  ) {
    return '/';
  }
  const raw = rawPathOf(value);
  if (
    CLOSED_PATHS.has(pathOf(value)) ||
    CLOSED_PREFIXES.some((prefix) => raw.startsWith(prefix))
  ) {
    return '/';
  }
  return value;
}

export function nextOf(search: string): string {
  return safeNext(new URLSearchParams(search).get('next'));
}

export function signInPath(asked: string): string {
  const next = safeNext(asked);
  return next === '/'
    ? SIGN_IN_PATH
    : `${SIGN_IN_PATH}?next=${encodeURIComponent(next)}`;
}
