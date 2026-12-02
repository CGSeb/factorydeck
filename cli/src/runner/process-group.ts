import { type ChildProcess, spawn } from 'node:child_process';

export const KILL_AFTER_MS = 10_000;

export interface Exit {
  code: number | null;
  signal: NodeJS.Signals | null;
}

const running = new Set<ChildProcess>();
let watchingExit = false;

function signalGroup(child: ChildProcess, signal: NodeJS.Signals): void {
  if (child.pid === undefined) return;
  try {
    process.kill(-child.pid, signal);
  } catch {
    return;
  }
}

function stopAllOnExit(): void {
  if (watchingExit) return;
  watchingExit = true;
  process.once('exit', () => {
    for (const child of running) signalGroup(child, 'SIGTERM');
  });
}

export type Sleep = (ms: number, signal?: AbortSignal) => Promise<void>;

export interface Group {
  child: ChildProcess;
  started: Promise<Error | undefined>;
  exited: Promise<Exit>;
  closed: Promise<void>;
}

export interface GroupOptions {
  cwd: string;
  env: Record<string, string | undefined>;
  stdout: 'pipe' | 'ignore';
}

export function startGroup(
  command: string,
  args: string[],
  options: GroupOptions,
): Group {
  const child = spawn(command, args, {
    cwd: options.cwd,
    env: options.env,
    detached: true,
    stdio: ['pipe', options.stdout, 'pipe'],
  });
  const started = new Promise<Error | undefined>((resolve) => {
    child.once('spawn', () => resolve(undefined));
    child.once('error', (error) => resolve(error));
  });
  const exited = new Promise<Exit>((resolve) => {
    child.once('exit', (code, signal) => resolve({ code, signal }));
    child.once('error', () => resolve({ code: null, signal: null }));
  });
  const closed = new Promise<void>((resolve) => {
    child.once('close', () => resolve());
    child.once('error', () => resolve());
  });
  child.stdin?.on('error', () => undefined);
  stopAllOnExit();
  running.add(child);
  void closed.then(() => running.delete(child));
  return { child, started, exited, closed };
}

export async function stopGroup(group: Group, sleep: Sleep): Promise<void> {
  if (group.child.pid === undefined) return;
  signalGroup(group.child, 'SIGTERM');
  const waiting = new AbortController();
  const killed = sleep(KILL_AFTER_MS, waiting.signal).then(() => {
    if (!waiting.signal.aborted) signalGroup(group.child, 'SIGKILL');
  });
  await group.closed;
  waiting.abort();
  await killed;
}
