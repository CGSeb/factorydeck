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

export function start(env: Record<string, string>, cwd?: string): Run {
  const child = spawn(process.execPath, [MAIN], {
    env: {
      PATH: process.env.PATH,
      FACTORYDECK_HOST: '',
      FACTORYDECK_PUBLIC_URL: '',
      FACTORYDECK_REFRESH_SECONDS: '',
      FACTORYDECK_INGEST_INTERVAL_SECONDS: '',
      CLAUDE_PROJECTS_DIR: '',
      CODEX_SESSIONS_DIR: '',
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
  attempts = 100,
): Promise<void> {
  for (let i = 0; i < attempts && !check(); i++) {
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
}

export async function freePort(): Promise<number> {
  const free = await occupy();
  const port = portOf(free);
  await new Promise((resolve) => free.close(resolve));
  return port;
}
