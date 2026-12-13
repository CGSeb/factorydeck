import { execFile } from 'node:child_process';
import {
  CLI_OF,
  HOST_CLI_TIMEOUT_MS,
  type HostCliOptions,
  type HostCliSandbox,
  type SandboxTarget,
  inHostCliSandbox,
} from '../team/host-cli.ts';

export const CLI_TIMEOUT_MS = HOST_CLI_TIMEOUT_MS;
export const NO_TEMPORARY_FOLDER = 'Could not create a temporary folder';

export type RunCli = (args: string[]) => Promise<unknown>;

export function firstLine(text: string): string {
  return (
    text
      .split(/\r?\n/)
      .map((line) => line.trim())
      .find((line) => line !== '') ?? ''
  );
}

const GRAPHQL_PREFIX = 'GraphQL: ';
const GRAPHQL_PATH = / \([^()\s]+\)(?:, |$)/;

// gh repeats a GraphQL error once per field it applies to, all on one line.
export function errorLine(stderr: string, stdout: string): string {
  const line = firstLine(stderr) || firstLine(stdout);
  if (!line.startsWith(GRAPHQL_PREFIX)) return line;
  const messages = line
    .slice(GRAPHQL_PREFIX.length)
    .split(GRAPHQL_PATH)
    .filter((message) => message !== '');
  const distinct = new Set(messages);
  if (distinct.size === messages.length) return line;
  return `${GRAPHQL_PREFIX}${[...distinct].join(', ')}`;
}

interface ExecError extends Error {
  code?: string | number | null;
  killed?: boolean;
  signal?: string | null;
}

function failure(
  { cli, timeoutMs }: { cli: string; timeoutMs: number },
  error: ExecError,
  { stdout, stderr }: { stdout: string; stderr: string },
): Error {
  if (error.code === 'ENOENT') return new Error(`${cli} not found`);
  if (error.code === 'EACCES') return new Error(`${cli} cannot be run`);
  if (error.killed === true || error.signal === 'SIGTERM') {
    return new Error(
      `${cli} did not answer within ${String(Math.round(timeoutMs / 1000))} seconds`,
    );
  }
  const message = errorLine(stderr, stdout);
  return new Error(
    message === ''
      ? `${cli} failed with exit code ${String(error.code)}`
      : message,
  );
}

function execute(
  cli: string,
  args: string[],
  { env, cwd }: HostCliSandbox,
  timeoutMs: number,
): Promise<unknown> {
  return new Promise((resolve, reject) => {
    execFile(
      cli,
      args,
      {
        cwd,
        env,
        timeout: timeoutMs,
        maxBuffer: 256 * 1024 * 1024,
        encoding: 'utf8',
      },
      (error, stdout, stderr) => {
        if (error !== null) {
          reject(failure({ cli, timeoutMs }, error, { stdout, stderr }));
          return;
        }
        try {
          resolve(JSON.parse(stdout) as unknown);
        } catch {
          reject(new Error(`${cli} did not return JSON: ${firstLine(stdout)}`));
        }
      },
    );
  });
}

export function withHostname(args: string[], host: string): string[] {
  return args[0] === 'api'
    ? ['api', '--hostname', host, ...args.slice(1)]
    : args;
}

export function cliRunner(
  target: SandboxTarget,
  {
    commands = {},
    timeoutMs = CLI_TIMEOUT_MS,
    serverEnv,
    tempRoot,
  }: HostCliOptions = {},
): RunCli {
  const cli = commands[target.gitHost] ?? CLI_OF[target.gitHost];
  return async (args) => {
    const done = await inHostCliSandbox(
      target,
      { serverEnv, tempRoot },
      (sandbox) =>
        execute(cli, withHostname(args, target.host), sandbox, timeoutMs),
    );
    if (!done.ok) throw new Error(NO_TEMPORARY_FOLDER);
    return done.value;
  };
}
