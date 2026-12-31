import { spawn } from 'node:child_process';
import type { CommandResult, Run } from './context.ts';

const running = new Set<number>();

export function stopRunning(): void {
  for (const pid of running) killGroup(pid);
}

export const run: Run = (program, args, options = {}) =>
  new Promise<CommandResult>((resolve) => {
    const child = spawn(program, args, {
      stdio: ['pipe', 'pipe', 'pipe'],
      detached: true,
    });
    let stdout = '';
    let stderr = '';
    let settled = false;
    if (child.pid !== undefined) running.add(child.pid);
    const settle = (result: CommandResult): void => {
      if (settled) return;
      settled = true;
      if (child.pid !== undefined) running.delete(child.pid);
      clearTimeout(timer);
      resolve(result);
    };
    const timer =
      options.timeoutMs === undefined
        ? undefined
        : setTimeout(() => {
            killGroup(child.pid);
            child.stdout.destroy();
            child.stderr.destroy();
            const seconds = String(Math.round((options.timeoutMs ?? 0) / 1000));
            settle({ failure: `timed out after ${seconds} seconds` });
          }, options.timeoutMs);
    child.stdout.on('data', (chunk: Buffer) => (stdout += chunk.toString()));
    child.stderr.on('data', (chunk: Buffer) => (stderr += chunk.toString()));
    child.stdin.on('error', () => undefined);
    child.stdin.end(options.input);
    child.once('error', (error: NodeJS.ErrnoException) => {
      settle({
        failure:
          error.code === 'ENOENT' ? `${program} was not found` : error.message,
      });
    });
    child.once('close', (code) => settle({ code: code ?? 1, stdout, stderr }));
  });

function killGroup(pid: number | undefined): void {
  if (pid === undefined) return;
  try {
    process.kill(-pid, 'SIGKILL');
  } catch {
    return;
  }
}
