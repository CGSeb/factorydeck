import { execFile } from 'node:child_process';
import {
  CLI_OF,
  HOST_CLI_TIMEOUT_MS,
  type HostCliFailure,
  type HostCliOptions,
  type SandboxTarget,
  failureOf,
  httpStatus,
  inHostCliSandbox,
} from '../team/host-cli.ts';
import { BAD_TOKEN, cliMissing, unreachableHost } from '../team/token-check.ts';
import { firstLine, withHostname } from './command.ts';

export const CANNOT_WRITE_ISSUES =
  "Token cannot write to this repository's issues";

export type IssueCliResult =
  | { ok: true; value: unknown }
  | {
      ok: false;
      failure: HostCliFailure;
      status: number | undefined;
      message: string;
      timedOut?: true;
    };

export type IssueCli = (
  args: string[],
  timeoutMs?: number,
) => Promise<IssueCliResult>;

export type IssueCliFactory = (target: SandboxTarget) => IssueCli;

interface ExecError extends Error {
  code?: string | number | null;
  killed?: boolean;
  signal?: string | null;
}

function parsed(stdout: string): IssueCliResult {
  if (stdout.trim() === '') return { ok: true, value: null };
  try {
    return { ok: true, value: JSON.parse(stdout) as unknown };
  } catch {
    return {
      ok: false,
      failure: 'unreachable',
      status: undefined,
      message: '',
    };
  }
}

function execute(
  command: string,
  args: string[],
  { env, cwd }: { env: Record<string, string>; cwd: string },
  timeoutMs: number,
): Promise<IssueCliResult> {
  return new Promise((resolve) => {
    execFile(
      command,
      args,
      {
        cwd,
        env,
        timeout: Math.max(1, timeoutMs),
        maxBuffer: 64 * 1024 * 1024,
        encoding: 'utf8',
      },
      (error: ExecError | null, stdout, stderr) => {
        if (error === null) {
          resolve(parsed(stdout));
          return;
        }
        const timedOut = error.killed === true || error.signal != null;
        resolve({
          ok: false,
          failure: failureOf(error, stderr),
          status: timedOut ? undefined : httpStatus(stderr),
          message: firstLine(stderr) || firstLine(stdout),
          ...(timedOut ? { timedOut: true as const } : {}),
        });
      },
    );
  });
}

export function issueCli(
  target: SandboxTarget,
  {
    commands = {},
    timeoutMs = HOST_CLI_TIMEOUT_MS,
    serverEnv,
    tempRoot,
  }: HostCliOptions = {},
): IssueCli {
  const command = commands[target.gitHost] ?? CLI_OF[target.gitHost];
  return async (args, callTimeoutMs = timeoutMs) => {
    const done = await inHostCliSandbox(
      target,
      { serverEnv, tempRoot },
      (sandbox) =>
        execute(
          command,
          withHostname(args, target.host),
          sandbox,
          callTimeoutMs,
        ),
    );
    return done.ok
      ? done.value
      : { ok: false, failure: 'unreachable', status: undefined, message: '' };
  };
}

export function hostMessage(
  target: Pick<SandboxTarget, 'gitHost' | 'host'>,
  result: Extract<IssueCliResult, { ok: false }>,
  write: boolean,
): string {
  if (result.failure === 'missing') return cliMissing(CLI_OF[target.gitHost]);
  if (result.status === 401) return BAD_TOKEN;
  if (result.status === 403 && write) return CANNOT_WRITE_ISSUES;
  if (result.status === undefined || result.message === '') {
    return unreachableHost(target.host);
  }
  return result.message;
}
