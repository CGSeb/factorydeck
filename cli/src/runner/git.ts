import { type Sleep, startGroup, stopGroup } from './process-group.ts';
import { firstLine } from './texts.ts';

const ERROR_LINE = /^(fatal|error):/;

export type GitResult =
  | { status: 'ok'; stdout: string }
  | { status: 'failed'; error: string }
  | { status: 'stopped' };

export interface GitPlace {
  env: Record<string, string | undefined>;
  signal: AbortSignal;
  sleep: Sleep;
}

function errorLine(
  stderr: string,
  args: string[],
  code: number | null,
): string {
  const lines = stderr.split(/\r?\n/).filter((line) => line.trim() !== '');
  const line = lines.find((found) => ERROR_LINE.test(found)) ?? lines[0];
  if (line !== undefined) return firstLine(line);
  return `git ${args[0] ?? ''} exited with code ${String(code)}`;
}

export async function git(
  args: string[],
  cwd: string,
  place: GitPlace,
): Promise<GitResult> {
  if (place.signal.aborted) return { status: 'stopped' };
  const group = startGroup('git', args, {
    cwd,
    env: { ...place.env, GIT_TERMINAL_PROMPT: '0' },
    stdout: 'pipe',
  });
  group.child.stdin?.end();
  const out: Buffer[] = [];
  const err: Buffer[] = [];
  group.child.stdout?.on('data', (chunk: Buffer) => out.push(chunk));
  group.child.stderr?.on('data', (chunk: Buffer) => err.push(chunk));
  const stop = (): void => void stopGroup(group, place.sleep);
  place.signal.addEventListener('abort', stop, { once: true });
  const startError = await group.started;
  const exit = await group.exited;
  await group.closed;
  place.signal.removeEventListener('abort', stop);
  if (place.signal.aborted) return { status: 'stopped' };
  if (startError !== undefined)
    return { status: 'failed', error: startError.message };
  if (exit.code === 0) {
    return { status: 'ok', stdout: Buffer.concat(out).toString('utf8') };
  }
  return {
    status: 'failed',
    error: errorLine(Buffer.concat(err).toString('utf8'), args, exit.code),
  };
}
