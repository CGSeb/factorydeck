import { stat } from 'node:fs/promises';
import path from 'node:path';
import { type Agent, fileKeyOf } from '../../../src/cli-ingest/batch.ts';
import {
  codexSessionCwd,
  findCodexFiles,
} from '../../../src/ingest/codex-files.ts';
import { mapConcurrent } from '../../../src/ingest/concurrent.ts';
import { sessionCwd } from '../../../src/ingest/factory.ts';
import { type LogFile, findLogFiles } from '../../../src/ingest/files.ts';
import { wslPath } from '../../../src/ingest/wsl.ts';
import { isWsl } from '../browser.ts';
import type { Context } from '../context.ts';

export interface PushLog {
  path: string;
  fileKey: string;
  agent: Agent;
  sessionId: string;
  subAgentId: string | null;
  size: number;
  home: string;
  file: LogFile;
}

export interface PushSession {
  key: string;
  logs: PushLog[];
  cwd: string | null;
}

export interface LogHome {
  home: string;
  claude: string;
  codex: string;
}

const FILE_READS = 32;

function lastLine(text: string | undefined): string {
  return (text ?? '').trim().split(/\r?\n/).at(-1)?.trim() ?? '';
}

export function configuredFolder(
  context: Context,
  name: string,
  fallback: string[],
): string {
  const value = (context.env[name] ?? '').trim();
  if (value === '') return path.join(context.homedir, ...fallback);
  if (value === '~') return context.homedir;
  if (value.startsWith('~/')) return path.join(context.homedir, value.slice(2));
  return path.resolve(context.cwd, value);
}

const CMD_FALLBACK = '/mnt/c/Windows/System32/cmd.exe';

async function windowsProfile(context: Context): Promise<string> {
  for (const command of ['cmd.exe', CMD_FALLBACK]) {
    const profile = lastLine(
      await context.exec(command, ['/c', 'echo %USERPROFILE%']),
    );
    if (profile !== '') return profile;
  }
  return '';
}

async function windowsHome(context: Context): Promise<LogHome | undefined> {
  const profile = await windowsProfile(context);
  if (profile === '' || profile.includes('%')) return undefined;
  const converted = lastLine(await context.exec('wslpath', ['-u', profile]));
  const linux = converted === '' ? wslPath(profile) : converted;
  if (linux === profile) return undefined;
  return {
    home: profile,
    claude: path.join(linux, '.claude', 'projects'),
    codex: path.join(linux, '.codex', 'sessions'),
  };
}

export function underWsl(context: Context): boolean {
  return context.platform === 'linux' && isWsl(context);
}

async function logHomes(context: Context): Promise<LogHome[]> {
  const own: LogHome = {
    home: context.homedir,
    claude: configuredFolder(context, 'CLAUDE_PROJECTS_DIR', [
      '.claude',
      'projects',
    ]),
    codex: configuredFolder(context, 'CODEX_SESSIONS_DIR', [
      '.codex',
      'sessions',
    ]),
  };
  if (!underWsl(context)) return [own];
  const windows = await windowsHome(context);
  return windows === undefined ? [own] : [own, windows];
}

async function sizeOf(file: string): Promise<number | undefined> {
  return stat(file).then(
    (stats) => (stats.isFile() ? stats.size : undefined),
    () => undefined,
  );
}

async function pushLogOf(
  file: LogFile,
  home: string,
): Promise<PushLog | undefined> {
  const size = await sizeOf(file.path);
  if (size === undefined) return undefined;
  const subAgentId = file.subAgent?.id ?? file.codex?.subAgentId ?? null;
  const agent: Agent = file.codex === undefined ? 'claude-code' : 'codex';
  return {
    path: file.path,
    fileKey: fileKeyOf(agent, file.sessionId, subAgentId),
    agent,
    sessionId: file.sessionId,
    subAgentId,
    size,
    home,
    file,
  };
}

async function logsOfHome(home: LogHome, wsl: boolean): Promise<PushLog[]> {
  const files = [
    ...(await findLogFiles(home.claude).catch((): LogFile[] => [])),
    ...(await findCodexFiles(home.codex, { wsl })),
  ];
  const logs = await mapConcurrent(files, FILE_READS, (file) =>
    pushLogOf(file, home.home),
  );
  return logs.filter((log) => log !== undefined);
}

function largestByKey(logs: readonly PushLog[]): PushLog[] {
  const byKey = new Map<string, PushLog>();
  for (const log of logs) {
    const known = byKey.get(log.fileKey);
    if (known === undefined || log.size > known.size) {
      byKey.set(log.fileKey, log);
    }
  }
  return [...byKey.values()];
}

async function cwdOf(logs: readonly PushLog[]): Promise<string | null> {
  if (logs.some((log) => log.agent === 'codex')) {
    return codexSessionCwd(logs.map((log) => log.file));
  }
  const cwd = await sessionCwd({
    main: logs.find((log) => log.subAgentId === null)?.path,
    subAgents: logs.flatMap((log) =>
      log.subAgentId === null ? [] : [{ id: log.subAgentId, path: log.path }],
    ),
  });
  return cwd ?? null;
}

function groupBySession(logs: readonly PushLog[]): Map<string, PushLog[]> {
  const groups = new Map<string, PushLog[]>();
  for (const log of logs) {
    const key = `${log.agent}/${log.sessionId}`;
    const group = groups.get(key);
    if (group === undefined) groups.set(key, [log]);
    else group.push(log);
  }
  return groups;
}

export async function sessionsOfHomes(
  homes: readonly LogHome[],
  wsl: boolean,
): Promise<PushSession[]> {
  const found: PushLog[] = [];
  for (const home of homes) {
    found.push(...(await logsOfHome(home, wsl)));
  }
  const groups = [...groupBySession(largestByKey(found))];
  return mapConcurrent(groups, FILE_READS, async ([key, logs]) => {
    const cwd = await cwdOf(logs);
    return { key, logs, cwd: cwd === null || !wsl ? cwd : wslPath(cwd) };
  });
}

export async function findSessions(context: Context): Promise<PushSession[]> {
  return sessionsOfHomes(await logHomes(context), underWsl(context));
}
