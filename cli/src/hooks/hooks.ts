import path from 'node:path';
import type { Context } from '../context.ts';
import { configuredFolder, underWsl } from '../push/logs.ts';
import {
  installClaude,
  installedClaude,
  parseSettings,
  settingsText,
  uninstallClaude,
} from './claude.ts';
import {
  installCodex,
  isOurNotify,
  readCodex,
  uninstallCodex,
} from './codex.ts';
import {
  HOOK_TAIL,
  hookArgs,
  missingPath,
  quotedPaths,
  shellCommand,
} from './command.ts';
import { isFolder, readSettings, writeKeeping } from './files.ts';

export const HOOKS_ACTIONS = ['install', 'uninstall'] as const;

export type HooksAction = (typeof HOOKS_ACTIONS)[number];

type Plan = { message: string; text?: string } | 'unwritable' | undefined;

interface Agent {
  name: string;
  folder: (context: Context) => string;
  file: string;
  install: (text: string, args: string[]) => Plan;
  uninstall: (text: string) => Plan;
  installedPaths: (text: string) => string[] | undefined;
}

const claudeCode: Agent = {
  name: 'Claude Code',
  folder: (context) =>
    configuredFolder(context, 'CLAUDE_CONFIG_DIR', ['.claude']),
  file: 'settings.json',
  install: (text, args) => {
    const settings = parseSettings(text);
    if (settings === undefined) return undefined;
    const change = installClaude(settings, shellCommand(args));
    if (change === 'unchanged') return { message: 'already installed' };
    return {
      message: change === 'installed' ? 'hooks installed' : 'hooks updated',
      text: settingsText(settings),
    };
  },
  uninstall: (text) => {
    const settings = parseSettings(text);
    if (settings === undefined) return undefined;
    return uninstallClaude(settings)
      ? { message: 'hooks removed', text: settingsText(settings) }
      : { message: 'not installed' };
  },
  installedPaths: (text) => {
    const settings = parseSettings(text);
    const command =
      settings === undefined ? undefined : installedClaude(settings);
    return command === undefined ? undefined : quotedPaths(command);
  },
};

const codex: Agent = {
  name: 'Codex',
  folder: (context) => configuredFolder(context, 'CODEX_HOME', ['.codex']),
  file: 'config.toml',
  install: (text, args) => {
    const config = readCodex(text);
    if (config === undefined) return undefined;
    const result = installCodex(config, args);
    if (result === undefined) return 'unwritable';
    if ('usedBy' in result) {
      return {
        message: `notify already used by ${result.usedBy}; add factorydeck push --hook to it by hand`,
      };
    }
    if (result.change === 'unchanged') return { message: 'already installed' };
    return {
      message:
        result.change === 'installed' ? 'notify installed' : 'notify updated',
      text: result.text,
    };
  },
  uninstall: (text) => {
    const config = readCodex(text);
    if (config === undefined) return undefined;
    const next = uninstallCodex(config);
    if (next === undefined) return 'unwritable';
    return next === 'not installed'
      ? { message: next }
      : { message: 'notify removed', text: next.text };
  },
  installedPaths: (text) => {
    const notify = readCodex(text)?.notify;
    return notify === undefined || !isOurNotify(notify)
      ? undefined
      : notify.slice(0, -HOOK_TAIL.length).filter((part) => /[\\/]/.test(part));
  },
};

const AGENTS = [claudeCode, codex];

async function apply(
  agent: Agent,
  context: Context,
  plan: (text: string) => Plan,
): Promise<boolean> {
  const { out, err } = context.output;
  const folder = agent.folder(context);
  if (!(await isFolder(folder))) {
    out(`${agent.name}: not found.`);
    return true;
  }
  const file = path.join(folder, agent.file);
  const text = await readSettings(file);
  const result = text === undefined ? undefined : plan(text);
  if (result === undefined) {
    err(`${agent.name}: could not read ${file}.`);
    return false;
  }
  if (
    result === 'unwritable' ||
    (result.text !== undefined && !(await writeKeeping(file, result.text)))
  ) {
    err(`${agent.name}: could not write ${file}.`);
    return false;
  }
  out(`${agent.name}: ${result.message}.`);
  return true;
}

async function install(context: Context): Promise<number> {
  if (context.entryFile.includes('_npx')) {
    context.output.err('Install globally first: npm i -g factorydeck');
    return 1;
  }
  const args = hookArgs(context);
  let ok = true;
  for (const agent of AGENTS) {
    ok =
      (await apply(agent, context, (text) => agent.install(text, args))) && ok;
    if (agent === claudeCode && underWsl(context)) {
      context.output.out(
        'Claude Code (Windows): run factorydeck hooks install from Windows.',
      );
    }
  }
  return ok ? 0 : 1;
}

async function uninstall(context: Context): Promise<number> {
  let ok = true;
  for (const agent of AGENTS) {
    ok = (await apply(agent, context, (text) => agent.uninstall(text))) && ok;
  }
  return ok ? 0 : 1;
}

export function hooks(action: HooksAction, context: Context): Promise<number> {
  return action === 'install' ? install(context) : uninstall(context);
}

async function installedName(
  agent: Agent,
  context: Context,
): Promise<string | undefined> {
  const folder = agent.folder(context);
  if (!(await isFolder(folder))) return undefined;
  const text = await readSettings(path.join(folder, agent.file));
  const paths = text === undefined ? undefined : agent.installedPaths(text);
  if (paths === undefined) return undefined;
  const missing = missingPath(paths);
  return missing === undefined
    ? agent.name
    : `${agent.name} (command missing: ${missing})`;
}

export async function hooksLine(context: Context): Promise<string> {
  const names = await Promise.all(
    AGENTS.map((agent) => installedName(agent, context)),
  );
  const installed = names.filter((name) => name !== undefined);
  return `Hooks: ${installed.length === 0 ? 'none' : installed.join(', ')}`;
}
