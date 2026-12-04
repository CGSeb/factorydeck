/** Name under which a browser server in a container reaches the machine that serves the app. */
export const BROWSER_HOST = 'host.docker.internal';

const LOOPBACK = '127.0.0.1';
const EVERY_INTERFACE = '0.0.0.0';
const LOCAL_NAMES = new Set([LOOPBACK, 'localhost', '[::1]']);

type Environment = Record<string, string | undefined>;

/** The browser server of `PLAYWRIGHT_WS_ENDPOINT`, when one is set. */
export function browserEndpoint(env: Environment): string | undefined {
  const value = env['PLAYWRIGHT_WS_ENDPOINT']?.trim() ?? '';
  return value === '' ? undefined : value;
}

/** The address the app listens on: every interface only when a browser server has to reach it. */
export function listenHost(env: Environment): string {
  return browserEndpoint(env) === undefined ? LOOPBACK : EVERY_INTERFACE;
}

/** The address the browser opens for a page of this machine. */
export function browserUrl(url: string, env: Environment): string {
  if (browserEndpoint(env) === undefined) return url;
  const parsed = new URL(url);
  if (!LOCAL_NAMES.has(parsed.hostname)) return url;
  parsed.hostname = BROWSER_HOST;
  return parsed.toString();
}
