import { type ChildProcess, spawn } from 'node:child_process';
import { type Server, createServer } from 'node:net';
import { join } from 'node:path';

const MAIN = join(import.meta.dirname, '..', 'server', 'main.ts');
export const DATABASE_URL = 'postgres://user:secret@127.0.0.1:1/factorydeck';

export interface Run {
  child: ChildProcess;
  output: () => string;
  errors: () => string;
  exited: Promise<number | null>;
}

/**
 * `merged` sends stderr to the stdout pipe: with two pipes, the order in which
 * their chunks arrive says nothing about the order the server wrote them in.
 */
export function start(
  env: Record<string, string>,
  cwd?: string,
  streams: 'split' | 'merged' = 'split',
): Run {
  const [command, args] =
    streams === 'merged'
      ? ['/bin/sh', ['-c', 'exec "$0" "$1" 2>&1', process.execPath, MAIN]]
      : [process.execPath, [MAIN]];
  const child = spawn(command, args, {
    env: {
      PATH: process.env.PATH,
      FACTORYDECK_HOST: '',
      FACTORYDECK_PUBLIC_URL: '',
      FACTORYDECK_REFRESH_SECONDS: '',
      FACTORYDECK_INGEST_INTERVAL_SECONDS: '',
      CLAUDE_PROJECTS_DIR: '',
      CODEX_SESSIONS_DIR: '',
      FACTORYDECK_CLI_UPDATE_CHECK: 'off',
      ...env,
    },
    cwd,
  });
  let output = '';
  let errors = '';
  child.stdout.on('data', (chunk: Buffer) => (output += chunk.toString()));
  child.stderr.on('data', (chunk: Buffer) => {
    output += chunk.toString();
    errors += chunk.toString();
  });
  const exited = new Promise<number | null>((resolve) =>
    child.once('exit', resolve),
  );
  return { child, output: () => output, errors: () => errors, exited };
}

export function occupy(): Promise<Server> {
  return new Promise((resolve) => {
    const server = createServer().listen(0, '127.0.0.1', () => resolve(server));
  });
}

export function portOf(server: Server): number {
  const address = server.address();
  return typeof address === 'object' && address ? address.port : 0;
}

export async function waitFor(
  check: () => boolean,
  attempts = 1000,
): Promise<void> {
  for (let i = 0; i < attempts && !check(); i++) {
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
}

const handedOut = new Set<number>();
const PORT_FLOOR = 20_000;
const PORT_SPAN = 12_000;

/** A free port below the range the system hands out to outgoing connections, which could otherwise take it, as their own port, before the caller listens on it. */
export async function freePort(): Promise<number> {
  for (let attempt = 0; attempt < 100; attempt += 1) {
    const port = PORT_FLOOR + Math.floor(Math.random() * PORT_SPAN);
    if (handedOut.has(port)) continue;
    const taken = await new Promise<boolean>((resolve) => {
      const probe = createServer();
      probe.once('error', () => resolve(true));
      probe.listen(port, '127.0.0.1', () => {
        probe.close(() => resolve(false));
      });
    });
    if (!taken) {
      handedOut.add(port);
      return port;
    }
  }
  const free = await occupy();
  const port = portOf(free);
  await new Promise((resolve) => free.close(resolve));
  return port;
}
