import {
  MAX_RUNNER_NAME,
  RUNNER_HEADER,
  isRunnerName,
} from '../../src/runners/runner-name.ts';
import { invalidServerUrl, serverOrigin } from './origin.ts';

export { RUNNER_HEADER };
export const URL_VARIABLE = 'FACTORYDECK_URL';
export const TOKEN_VARIABLE = 'FACTORYDECK_RUNNER_TOKEN';
export const NAME_VARIABLE = 'FACTORYDECK_RUNNER_NAME';
export const URL_MISSING = `Set ${URL_VARIABLE} with ${TOKEN_VARIABLE}.`;
export const NAME_INVALID = `${NAME_VARIABLE} must be 1 to 64 letters, digits, ., _ or -`;
const OUTSIDE_NAME = /[^A-Za-z0-9._-]/;

type Env = Record<string, string | undefined>;

export interface RunnerTokenLogin {
  origin: string;
  token: string;
  name: string;
}

export type RunnerTokenSetup =
  | { kind: 'none' }
  | { kind: 'refused'; message: string }
  | ({ kind: 'token' } & RunnerTokenLogin);

export function variable(env: Env, name: string): string | undefined {
  const value = (env[name] ?? '').trim();
  return value === '' ? undefined : value;
}

export function defaultRunnerName(hostname: string): string {
  const name = Array.from(hostname.trim())
    .map((character) => (OUTSIDE_NAME.test(character) ? '-' : character))
    .slice(0, MAX_RUNNER_NAME)
    .join('');
  return name === '' ? 'unknown' : name;
}

export function urlOrigin(
  env: Env,
): { origin: string | undefined } | { message: string } {
  const url = variable(env, URL_VARIABLE);
  if (url === undefined) return { origin: undefined };
  const origin = serverOrigin(url);
  return origin === undefined ? { message: invalidServerUrl(url) } : { origin };
}

export function runnerTokenSetup(env: Env, hostname: string): RunnerTokenSetup {
  const token = variable(env, TOKEN_VARIABLE);
  if (token === undefined) return { kind: 'none' };
  const url = urlOrigin(env);
  if ('message' in url) return { kind: 'refused', message: url.message };
  if (url.origin === undefined) {
    return { kind: 'refused', message: URL_MISSING };
  }
  const given = variable(env, NAME_VARIABLE);
  if (given !== undefined && !isRunnerName(given)) {
    return { kind: 'refused', message: NAME_INVALID };
  }
  return {
    kind: 'token',
    origin: url.origin,
    token,
    name: given ?? defaultRunnerName(hostname),
  };
}

export function runnerTokenRefused(origin: string): string {
  return `Runner token refused by ${origin}: create a new one on the Runners page.`;
}

export function runnerTokenEnv(login: RunnerTokenLogin): Env {
  return {
    [URL_VARIABLE]: login.origin,
    [TOKEN_VARIABLE]: login.token,
    [NAME_VARIABLE]: login.name,
  };
}
