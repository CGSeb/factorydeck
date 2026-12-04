export const BROWSER_HOST = 'host.docker.internal';

const LOOPBACK = '127.0.0.1';
const EVERY_INTERFACE = '0.0.0.0';
const LOCAL_NAMES = new Set([LOOPBACK, 'localhost', '[::1]']);

type Environment = Record<string, string | undefined>;

export function browserEndpoint(env: Environment): string | undefined {
  const value = env['PLAYWRIGHT_WS_ENDPOINT']?.trim() ?? '';
  return value === '' ? undefined : value;
}

export function listenHost(env: Environment): string {
  return browserEndpoint(env) === undefined ? LOOPBACK : EVERY_INTERFACE;
}

export function browserUrl(url: string, env: Environment): string {
  if (browserEndpoint(env) === undefined) return url;
  const parsed = new URL(url);
  if (!LOCAL_NAMES.has(parsed.hostname)) return url;
  parsed.hostname = BROWSER_HOST;
  return parsed.toString();
}
