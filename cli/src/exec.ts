import { execFile } from 'node:child_process';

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
