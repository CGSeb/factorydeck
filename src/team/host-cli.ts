import { execFile } from 'node:child_process';
import { mkdir, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

export type GitHostKind = 'github' | 'gitlab';

export const HOST_CLI_TIMEOUT_MS = 30_000;

export type HostCliFailure =
  'missing' | 'unauthorized' | 'forbidden' | 'not-found' | 'unreachable';

export type ResponseHeaders = Readonly<Record<string, string>>;

export type HostCliResult =
  | { ok: true; value: unknown; headers?: ResponseHeaders }
  | { ok: false; failure: HostCliFailure };

export interface HostCliCall {
  gitHost: GitHostKind;
  host: string;
  token: string;
  args: string[];
  raw?: boolean;
  include?: boolean;
}

export type RunHostCli = (call: HostCliCall) => Promise<HostCliResult>;

export interface HostCliOptions {
  commands?: Partial<Record<GitHostKind, string>>;
  timeoutMs?: number;
  serverEnv?: NodeJS.ProcessEnv;
  tempRoot?: string;
}

export const CLI_OF: Record<GitHostKind, string> = {
  github: 'gh',
  gitlab: 'glab',
};

const INHERITED = [
  'PATH',
  'HTTP_PROXY',
  'HTTPS_PROXY',
  'NO_PROXY',
  'ALL_PROXY',
  'http_proxy',
  'https_proxy',
  'no_proxy',
  'all_proxy',
  'SSL_CERT_FILE',
  'SSL_CERT_DIR',
  'NODE_EXTRA_CA_CERTS',
];

function inherited(serverEnv: NodeJS.ProcessEnv): Record<string, string> {
  const env: Record<string, string> = {};
  for (const name of INHERITED) {
    const value = serverEnv[name];
    if (value !== undefined) env[name] = value;
  }
  return env;
}

function tokenEnv(
  { gitHost, host, token }: Pick<HostCliCall, 'gitHost' | 'host' | 'token'>,
  configDir: string,
): Record<string, string> {
  if (gitHost === 'github') {
    return {
      GH_TOKEN: token,
      GH_ENTERPRISE_TOKEN: token,
      ...(host === 'github.com' ? {} : { GH_HOST: host }),
      GH_CONFIG_DIR: configDir,
    };
  }
  return {
    GITLAB_TOKEN: token,
    GITLAB_HOST: host,
    GLAB_CONFIG_DIR: configDir,
  };
}

interface ExecError extends Error {
  code?: string | number | null;
  killed?: boolean;
  signal?: string | null;
}

export function httpStatus(output: string): number | undefined {
  const match =
    /HTTP (\d{3})/.exec(output) ??
    /\b(\d{3}) (?:Unauthorized|Forbidden|Not Found|Too Many Requests)\b/i.exec(
      output,
    );
  return match?.[1] === undefined ? undefined : Number(match[1]);
}

export function failureOf(error: ExecError, stderr: string): HostCliFailure {
  if (error.code === 'ENOENT') return 'missing';
  if (error.killed === true || error.signal != null) return 'unreachable';
  const status = httpStatus(stderr);
  if (status === 401) return 'unauthorized';
  if (status === 403 || status === 429) return 'forbidden';
  if (status === 404) return 'not-found';
  return 'unreachable';
}

export function splitIncluded(output: string): {
  headers: ResponseHeaders;
  body: string;
} {
  const end = /\r?\n\r?\n/.exec(output);
  const head = end === null ? output : output.slice(0, end.index);
  const body = end === null ? '' : output.slice(end.index + end[0].length);
  const headers: Record<string, string> = {};
  for (const line of head.split(/\r?\n/).slice(1)) {
    const colon = line.indexOf(':');
    if (colon <= 0) continue;
    const name = line.slice(0, colon).trim().toLowerCase();
    const value = line.slice(colon + 1).trim();
    const before = headers[name];
    headers[name] = before === undefined ? value : `${before}, ${value}`;
  }
  return { headers, body };
}

function parsed(stdout: string, include: boolean): HostCliResult {
  const split = include ? splitIncluded(stdout) : undefined;
  try {
    const value = JSON.parse(split?.body ?? stdout) as unknown;
    return split === undefined
      ? { ok: true, value }
      : { ok: true, value, headers: split.headers };
  } catch {
    return { ok: false, failure: 'unreachable' };
  }
}

interface Execution {
  command: string;
  args: string[];
  env: Record<string, string>;
  cwd: string;
  timeoutMs: number;
  raw: boolean;
  include: boolean;
}

function run({
  command,
  args,
  env,
  cwd,
  timeoutMs,
  raw,
  include,
}: Execution): Promise<HostCliResult> {
  return new Promise((resolve) => {
    execFile(
      command,
      args,
      { cwd, env, timeout: timeoutMs, maxBuffer: 16 * 1024 * 1024 },
      (error, stdout, stderr) => {
        if (error !== null) {
          resolve({ ok: false, failure: failureOf(error, String(stderr)) });
          return;
        }
        if (raw) {
          resolve({ ok: true, value: String(stdout) });
          return;
        }
        resolve(parsed(String(stdout), include));
      },
    );
  });
}

interface Folders {
  folder: string;
  configDir: string;
  workDir: string;
}

async function temporaryFolders(root: string): Promise<Folders | undefined> {
  let folder: string | undefined;
  try {
    folder = await mkdtemp(join(root, 'factorydeck-host-cli-'));
    const configDir = join(folder, 'config');
    const workDir = join(folder, 'work');
    await Promise.all([mkdir(configDir), mkdir(workDir)]);
    return { folder, configDir, workDir };
  } catch {
    if (folder !== undefined) {
      await rm(folder, { recursive: true, force: true }).catch(() => undefined);
    }
    return undefined;
  }
}

export interface HostCliSandbox {
  env: Record<string, string>;
  cwd: string;
}

export type SandboxTarget = Pick<HostCliCall, 'gitHost' | 'host' | 'token'>;

export async function inHostCliSandbox<T>(
  target: SandboxTarget,
  {
    serverEnv = process.env,
    tempRoot = tmpdir(),
  }: {
    serverEnv?: NodeJS.ProcessEnv | undefined;
    tempRoot?: string | undefined;
  },
  use: (sandbox: HostCliSandbox) => Promise<T>,
): Promise<{ ok: true; value: T } | { ok: false }> {
  const folders = await temporaryFolders(tempRoot);
  if (folders === undefined) return { ok: false };
  const { folder, configDir, workDir } = folders;
  try {
    const env = {
      ...inherited(serverEnv),
      ...tokenEnv(target, configDir),
      GH_PROMPT_DISABLED: '1',
      NO_COLOR: '1',
    };
    return { ok: true, value: await use({ env, cwd: workDir }) };
  } finally {
    await rm(folder, { recursive: true, force: true });
  }
}

export function hostCliRunner({
  commands = {},
  timeoutMs = HOST_CLI_TIMEOUT_MS,
  serverEnv = process.env,
  tempRoot = tmpdir(),
}: HostCliOptions = {}): RunHostCli {
  return async (call) => {
    const done = await inHostCliSandbox(
      call,
      { serverEnv, tempRoot },
      ({ env, cwd }) =>
        run({
          command: commands[call.gitHost] ?? CLI_OF[call.gitHost],
          args: call.args,
          env,
          cwd,
          timeoutMs,
          raw: call.raw === true,
          include: call.include === true,
        }),
    );
    return done.ok ? done.value : { ok: false, failure: 'unreachable' };
  };
}
