import { mkdir, readFile, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import {
  NETWORK_TIMEOUT_MS,
  type SetupContext,
  errorOf,
  value,
} from './context.ts';
import type { SetupState } from './state.ts';

export interface Agent {
  id: 'claude-code' | 'codex';
  name: string;
  program: string;
}

export const CLAUDE_CODE: Agent = {
  id: 'claude-code',
  name: 'Claude Code',
  program: 'claude',
};
export const CODEX: Agent = { id: 'codex', name: 'Codex', program: 'codex' };

async function nonEmptyFile(file: string): Promise<boolean> {
  try {
    const found = await stat(file);
    return found.isFile() && found.size > 0;
  } catch {
    return false;
  }
}

async function claudeApiKeyStored(home: string): Promise<boolean> {
  try {
    const parsed: unknown = JSON.parse(
      await readFile(path.join(home, '.claude.json'), 'utf8'),
    );
    if (typeof parsed !== 'object' || parsed === null) return false;
    const key: unknown = Reflect.get(parsed, 'primaryApiKey');
    return typeof key === 'string' && key.trim() !== '';
  } catch {
    return false;
  }
}

async function claudeUsable(context: SetupContext): Promise<boolean> {
  const { env, home } = context;
  return (
    value(env, 'CLAUDE_CODE_OAUTH_TOKEN') !== undefined ||
    value(env, 'ANTHROPIC_API_KEY') !== undefined ||
    (await nonEmptyFile(path.join(home, '.claude', '.credentials.json'))) ||
    (await claudeApiKeyStored(home))
  );
}

export function codexHome(context: SetupContext): string {
  const given = value(context.env, 'CODEX_HOME');
  return given === undefined
    ? path.join(context.home, '.codex')
    : path.resolve(context.home, given);
}

async function codexUsable(
  context: SetupContext,
  state: SetupState,
): Promise<boolean> {
  const key = value(context.env, 'OPENAI_API_KEY');
  if (key !== undefined) {
    const error = errorOf(
      await context.run('codex', ['login', '--with-api-key'], {
        input: key,
        timeoutMs: NETWORK_TIMEOUT_MS,
      }),
    );
    if (error === undefined) {
      state.codexLogin = true;
      return true;
    }
    context.out(`Could not log Codex in with OPENAI_API_KEY: ${error}`);
  } else if (state.codexLogin) {
    const error = errorOf(
      await context.run('codex', ['logout'], {
        timeoutMs: NETWORK_TIMEOUT_MS,
      }),
    );
    if (error === undefined) state.codexLogin = false;
    else context.out(`Could not log Codex out: ${error}`);
  }
  return nonEmptyFile(path.join(codexHome(context), 'auth.json'));
}

export async function usableAgents(
  context: SetupContext,
  state: SetupState,
  working: Set<Agent>,
): Promise<Agent[]> {
  const found: Agent[] = [];
  const checks: [Agent, () => Promise<boolean>][] = [
    [CLAUDE_CODE, () => claudeUsable(context)],
    [CODEX, () => codexUsable(context, state)],
  ];
  for (const [agent, usable] of checks) {
    if (!working.has(agent)) continue;
    if (await usable()) found.push(agent);
    else context.out(`${agent.name}: no login, left out.`);
  }
  return found;
}

const TABLE = /^\s*\[/;
const FEATURES = /^\s*\[\s*features\s*\]\s*(#.*)?$/;
const MULTI_AGENT = /^\s*multi_agent\s*=/;
const DOTTED = /^\s*features\s*\.\s*multi_agent\s*=/;
const ENABLED = 'multi_agent = true';

function endOfTable(lines: string[], header: number): number {
  const next = lines.findIndex(
    (line, index) => index > header && TABLE.test(line),
  );
  return next === -1 ? lines.length : next;
}

export function withMultiAgent(text: string): string {
  const lines = text.split('\n');
  const header = lines.findIndex((line) => FEATURES.test(line));
  if (header !== -1) {
    const end = endOfTable(lines, header);
    const own = lines.findIndex(
      (line, index) => index > header && index < end && MULTI_AGENT.test(line),
    );
    if (own === -1) lines.splice(header + 1, 0, ENABLED);
    else lines[own] = ENABLED;
    return lines.join('\n');
  }
  const firstTable = lines.findIndex((line) => TABLE.test(line));
  const topEnd = firstTable === -1 ? lines.length : firstTable;
  const dotted = lines.findIndex(
    (line, index) => index < topEnd && DOTTED.test(line),
  );
  if (dotted !== -1) {
    lines[dotted] = `features.${ENABLED}`;
    return lines.join('\n');
  }
  if (text.trim() === '') return `[features]\n${ENABLED}\n`;
  const separator = text.endsWith('\n') ? '\n' : '\n\n';
  return `${text}${separator}[features]\n${ENABLED}\n`;
}

export async function enableCodexSubagents(
  context: SetupContext,
): Promise<void> {
  const file = path.join(codexHome(context), 'config.toml');
  let text = '';
  try {
    text = await readFile(file, 'utf8');
  } catch {
    text = '';
  }
  const updated = withMultiAgent(text);
  if (updated === text) return;
  await mkdir(path.dirname(file), { recursive: true });
  await writeFile(file, updated);
}
