import { Socket } from 'node:net';
import pg from 'pg';
import { loadRootEnvFile } from '../src/config/env.ts';

export const PING_TIMEOUT_MS = 5000;

export const MISSING_URL =
  'Set DATABASE_URL in the root .env (pnpm db:up starts a server in Docker) or in the environment.';

export const INVALID_URL = 'DATABASE_URL is not a valid PostgreSQL URL.';

type Target = { host: string; port: string; password: string };

export function pingTarget(url: string): Target | undefined {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return undefined;
  }
  if (parsed.protocol !== 'postgres:' && parsed.protocol !== 'postgresql:') {
    return undefined;
  }
  const host =
    parsed.hostname || parsed.searchParams.get('host') || 'localhost';
  return {
    host,
    port: parsed.port || parsed.searchParams.get('port') || '5432',
    password: decodeURIComponent(parsed.password),
  };
}

function reasonOf(error: unknown, password: string): string {
  const raw =
    error instanceof Error
      ? error.message ||
        (error as NodeJS.ErrnoException).code ||
        error.constructor.name
      : String(error);
  const reason = raw.replaceAll(/\s+/g, ' ').trim() || 'unknown error';
  return password === '' ? reason : reason.replaceAll(password, '***');
}

export async function pingDatabase(
  url: string | undefined,
  timeoutMs: number = PING_TIMEOUT_MS,
): Promise<string | undefined> {
  if (url === undefined || url.trim() === '') return MISSING_URL;
  const target = pingTarget(url.trim());
  if (target === undefined) return INVALID_URL;
  let socket: Socket | undefined;
  const client = new pg.Client({
    connectionString: url.trim(),
    connectionTimeoutMillis: timeoutMs,
    stream: () => (socket = new Socket()),
  });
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
    return `PostgreSQL at ${target.host}:${target.port} does not answer: ${reasonOf(error, target.password)}`;
  } finally {
    clearTimeout(timer);
    client.end().catch(() => undefined);
  }
}

export async function main(): Promise<number> {
  loadRootEnvFile();
  const problem = await pingDatabase(process.env['DATABASE_URL']);
  if (problem === undefined) return 0;
  process.stderr.write(`${problem}\n`);
  return 1;
}

if (import.meta.main) process.exitCode = await main();
