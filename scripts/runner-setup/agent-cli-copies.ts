import {
  access,
  constants,
  lstat,
  readdir,
  realpath,
  rm,
  stat,
} from 'node:fs/promises';
import path from 'node:path';
import { type Agent, CLAUDE_CODE, CODEX } from './agents.ts';
import type { CommandResult, SetupContext } from './context.ts';

export interface AgentCli {
  agent: Agent;
  npmPackage: string;
  branded: RegExp;
}

export const AGENT_CLIS: AgentCli[] = [
  {
    agent: CLAUDE_CODE,
    npmPackage: '@anthropic-ai/claude-code',
    branded: /^(\S+) \(Claude Code\)$/,
  },
  {
    agent: CODEX,
    npmPackage: '@openai/codex',
    branded: /^codex-cli (\S+)$/,
  },
];

const STABLE = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/;

export function agentClisRoot(home: string): string {
  return path.join(home, '.local', 'share', 'factorydeck', 'agent-clis');
}

export function agentClisBin(home: string): string {
  return path.join(agentClisRoot(home), 'bin');
}

export function stableVersion(text: string): string | undefined {
  return STABLE.test(text) ? text : undefined;
}

export function compareVersions(a: string, b: string): number {
  const left = a.split('.').map(Number);
  const right = b.split('.').map(Number);
  for (let index = 0; index < 3; index += 1) {
    const difference = (left[index] ?? 0) - (right[index] ?? 0);
    if (difference !== 0) return Math.sign(difference);
  }
  return 0;
}

export function brandedVersion(
  cli: AgentCli,
  result: CommandResult,
): string | undefined {
  if ('failure' in result || result.code !== 0) return undefined;
  const line = result.stdout
    .split(/\r?\n/)
    .map((text) => text.trim())
    .find((text) => text !== '');
  const match = cli.branded.exec(line ?? '');
  return match?.[1] === undefined ? undefined : stableVersion(match[1]);
}

async function executable(file: string): Promise<boolean> {
  try {
    await access(file, constants.X_OK);
    return (await stat(file)).isFile();
  } catch {
    return false;
  }
}

async function samePath(a: string, b: string): Promise<boolean> {
  if (path.resolve(a) === path.resolve(b)) return true;
  try {
    return (await realpath(a)) === (await realpath(b));
  } catch {
    return false;
  }
}

export async function imageExecutable(
  context: SetupContext,
  program: string,
): Promise<string | undefined> {
  const bin = agentClisBin(context.home);
  for (const folder of (context.env['PATH'] ?? '').split(':')) {
    if (!path.isAbsolute(folder) || (await samePath(folder, bin))) continue;
    const file = path.join(folder, program);
    if (await executable(file)) return file;
  }
  return undefined;
}

export async function entries(folder: string): Promise<string[]> {
  try {
    return await readdir(folder);
  } catch {
    return [];
  }
}

export async function exists(file: string): Promise<boolean> {
  try {
    await lstat(file);
    return true;
  } catch {
    return false;
  }
}

export async function discard(target: string): Promise<void> {
  try {
    await rm(target, { recursive: true, force: true });
  } catch {
    return;
  }
}
