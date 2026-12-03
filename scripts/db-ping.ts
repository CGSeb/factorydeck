import { Socket } from 'node:net';
import pg from 'pg';
import { loadRootEnvFile } from '../src/config/env.ts';

export const PING_TIMEOUT_MS = 5000;

export const MISSING_URL =
  'Set DATABASE_URL in the root .env (pnpm db:up starts a server in Docker) or in the environment.';

export const INVALID_URL = 'DATABASE_URL is not a valid PostgreSQL URL.';

type Target = { host: string; port: string; secrets: string[] };

const POSTGRES_SCHEME = /^postgres(?:ql)?:\/\//i;

function urlPassword(url: string): string {
  const userinfo = /^postgres(?:ql)?:\/\/([^/?#]*)@/i.exec(url)?.[1] ?? '';
  const colon = userinfo.indexOf(':');
  return colon === -1 ? '' : userinfo.slice(colon + 1);
}

function shownHost(host: string): string {
  return host.includes(':') && !host.startsWith('[') ? `[${host}]` : host;
}

function decoded(value: string): string {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

function driverClient(url: string, config: pg.ClientConfig = {}) {
  if (!POSTGRES_SCHEME.test(url)) return undefined;
  try {
    return new pg.Client({ ...config, connectionString: url });
  } catch {
    return undefined;
  }
}

function targetOf(client: pg.Client, url: string): Target {
  const password = urlPassword(url);
  return {
    host: shownHost(client.host),
    port: String(client.port),
    secrets: [
      password,
      decoded(password),
      typeof client.password === 'string' ? client.password : '',
    ].filter((secret) => secret !== ''),
  };
}

export function pingTarget(url: string): Target | undefined {
  const client = driverClient(url);
  return client === undefined ? undefined : targetOf(client, url);
}

function reasonOf(error: unknown, secrets: string[]): string {
  const raw =
    error instanceof Error
      ? error.message ||
        (error as NodeJS.ErrnoException).code ||
        error.constructor.name
      : String(error);
  const reason = raw.replaceAll(/\s+/g, ' ').trim() || 'unknown error';
  return secrets.reduce(
    (masked, secret) => masked.replaceAll(secret, '***'),
    reason,
  );
}

export async function pingDatabase(
  url: string | undefined,
  timeoutMs: number = PING_TIMEOUT_MS,
): Promise<string | undefined> {
  if (url === undefined || url.trim() === '') return MISSING_URL;
  let socket: Socket | undefined;
  const client = driverClient(url.trim(), {
    connectionTimeoutMillis: timeoutMs,
    stream: () => (socket = new Socket()),
  });
  if (client === undefined) return INVALID_URL;
  const target = targetOf(client, url.trim());
  client.on('error', () => undefined);
  let timer: NodeJS.Timeout | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(
      () => reject(new Error(`no answer within ${timeoutMs / 1000} seconds`)),
      timeoutMs,
    );
  });
  try {
    await Promise.race([
      (async () => {
        await client.connect();
        await client.query('select 1');
      })(),
      timeout,
    ]);
    return undefined;
  } catch (error) {
    socket?.destroy();
    return `PostgreSQL at ${target.host}:${target.port} does not answer: ${reasonOf(error, target.secrets)}`;
  } finally {
    clearTimeout(timer);
    client.end().catch(() => undefined);
  }
}

export async function main(): Promise<number> {
  process.removeAllListeners('warning');
  loadRootEnvFile();
  const problem = await pingDatabase(process.env['DATABASE_URL']);
  if (problem === undefined) return 0;
  process.stderr.write(`${problem}\n`);
  return 1;
}

if (import.meta.main) process.exitCode = await main();
