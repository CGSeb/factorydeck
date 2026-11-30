import { execFile } from 'node:child_process';
import type { RunScheduler } from './context.ts';

const EXEC_TIMEOUT_MS = 10_000;

export function execCommand(
  command: string,
  args: string[],
  cwd?: string,
): Promise<string | undefined> {
  return new Promise((resolve) => {
    execFile(
      command,
      args,
      { cwd, timeout: EXEC_TIMEOUT_MS, windowsHide: true, encoding: 'utf8' },
      (error, stdout) => resolve(error === null ? stdout : undefined),
    );
  });
}

const SCHEDULER_OUTPUT_BYTES = 16 * 1024 * 1024;

export function schedulerRunner(timeoutMs: number): RunScheduler {
  return (command, args, input) =>
    new Promise((resolve) => {
      const child = execFile(
        command,
        args,
        {
          timeout: timeoutMs,
          windowsHide: true,
          encoding: 'buffer',
          maxBuffer: SCHEDULER_OUTPUT_BYTES,
        },
        (error, stdout, stderr) => {
          if (error === null) resolve({ code: 0, stdout, stderr });
          else if (typeof error.code === 'number') {
            resolve({ code: error.code, stdout, stderr });
          } else if (error.code === 'ENOENT') {
            resolve({ failure: `the ${command} command was not found` });
          } else if (error.killed === true) {
            resolve({ failure: `${command} did not answer` });
          } else resolve({ failure: error.message });
        },
      );
      child.stdin?.on('error', () => undefined);
      child.stdin?.end(input);
    });
}

export const runScheduler = schedulerRunner(EXEC_TIMEOUT_MS);
