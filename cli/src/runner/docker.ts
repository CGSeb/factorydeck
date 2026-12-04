import { spawn } from 'node:child_process';
import { rmSync } from 'node:fs';
import { mkdtemp, open, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import {
  type Group,
  type Sleep,
  startGroup,
  stopGroup,
} from './process-group.ts';

export const COMMAND_MS = 30_000;

export interface DockerPlace {
  cwd: string;
  env: Record<string, string | undefined>;
  signal: AbortSignal;
  sleep: Sleep;
  now: () => number;
}

export type DockerResult =
  | { status: 'ok'; stdout: string }
  | { status: 'failed' | 'late'; error: string }
  | { status: 'stopped' };

export function lastLine(text: string): string {
  const lines = text.split(/\r?\n/).filter((line) => line.trim() !== '');
  return lines.at(-1)?.trim() ?? '';
}

function exitError(stderr: string, name: string, code: number | null): string {
  const line = lastLine(stderr);
  if (line !== '') return line;
  return `${name} exited with code ${String(code)}`;
}

function nameOf(args: string[]): string {
  const words = ['docker'];
  for (let index = 0; index < args.length; index += 1) {
    const arg = args[index] ?? '';
    if (arg === '-p' || arg === '-f') index += 1;
    else if (!arg.startsWith('-')) {
      words.push(arg);
      if (arg !== 'compose') break;
    }
  }
  return words.join(' ');
}

export interface Started {
  group: Group;
  result: Promise<DockerResult>;
}

export function startDocker(args: string[], place: DockerPlace): Started {
  const group = startGroup('docker', args, {
    cwd: place.cwd,
    env: place.env,
    stdout: 'pipe',
  });
  group.child.stdin?.end();
  const out: Buffer[] = [];
  const err: Buffer[] = [];
  group.child.stdout?.on('data', (chunk: Buffer) => out.push(chunk));
  group.child.stderr?.on('data', (chunk: Buffer) => err.push(chunk));
  const result = (async (): Promise<DockerResult> => {
    const startError = await group.started;
    const exit = await group.exited;
    await group.closed;
    if (place.signal.aborted) return { status: 'stopped' };
    if (startError !== undefined) {
      return { status: 'failed', error: startError.message };
    }
    if (exit.code === 0) {
      return { status: 'ok', stdout: Buffer.concat(out).toString('utf8') };
    }
    const stderr = Buffer.concat(err).toString('utf8');
    return {
      status: 'failed',
      error: exitError(stderr, nameOf(args), exit.code),
    };
  })();
  return { group, result };
}

async function limitReached(
  place: DockerPlace,
  startedAt: number,
  signal: AbortSignal,
): Promise<boolean> {
  while (!signal.aborted) {
    const left = startedAt + COMMAND_MS - place.now();
    if (left <= 0) return true;
    await place.sleep(left, signal);
  }
  return false;
}

export async function docker(
  args: string[],
  place: DockerPlace,
): Promise<DockerResult> {
  if (place.signal.aborted) return { status: 'stopped' };
  const startedAt = place.now();
  const started = startDocker(args, place);
  const stop = (): void => void stopGroup(started.group, place.sleep);
  place.signal.addEventListener('abort', stop, { once: true });
  const timer = new AbortController();
  let late = false;
  void limitReached(place, startedAt, timer.signal).then((reached) => {
    if (!reached || place.signal.aborted) return;
    late = true;
    stop();
  });
  const result = await started.result;
  timer.abort();
  place.signal.removeEventListener('abort', stop);
  if (result.status === 'stopped' || !late) return result;
  return {
    status: 'late',
    error: `${nameOf(args)} did not end within ${String(COMMAND_MS / 1000)} s`,
  };
}

const detachedFolders = new Set<string>();
let removingOnExit = false;

function removeFoldersOnExit(): void {
  if (removingOnExit) return;
  removingOnExit = true;
  process.once('exit', () => {
    for (const folder of detachedFolders) {
      rmSync(folder, { recursive: true, force: true });
    }
  });
}

export type Detached = Promise<string | undefined>;

export async function detachedDocker(
  args: string[],
  cwd: string,
  env: Record<string, string | undefined>,
): Detached {
  const folder = await mkdtemp(path.join(tmpdir(), 'factorydeck-docker-'));
  detachedFolders.add(folder);
  removeFoldersOnExit();
  const file = path.join(folder, 'stderr');
  const handle = await open(file, 'w');
  const child = spawn('docker', args, {
    cwd,
    env,
    detached: true,
    stdio: ['ignore', 'ignore', handle.fd],
  });
  const ended = new Promise<{ error?: Error; code: number | null }>(
    (resolve) => {
      child.once('error', (error) => resolve({ error, code: null }));
      child.once('exit', (code) => resolve({ code }));
    },
  );
  child.unref();
  await handle.close();
  const { error, code } = await ended;
  const stderr = await readFile(file, 'utf8').catch(() => '');
  await rm(folder, { recursive: true, force: true });
  detachedFolders.delete(folder);
  if (error !== undefined) return error.message;
  if (code === 0) return undefined;
  return exitError(stderr, nameOf(args), code);
}
