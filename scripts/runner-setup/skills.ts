import { mkdir, readFile, rm, stat } from 'node:fs/promises';
import path from 'node:path';
import { CLAUDE_CODE, type Agent } from './agents.ts';
import {
  type CommandResult,
  NETWORK_TIMEOUT_MS,
  type SetupContext,
  errorOf,
  value,
} from './context.ts';
import { withoutTrailingSlashes } from './trailing.ts';

export const DEFAULT_SKILLS_SOURCE = 'CGSeb/factorydeck-skills';
const GITHUB_SHORTHAND = /^([\w.-]+\/[\w.-]+)(?:@([^\s/]+))?$/;
const SCP_LIKE = /^[^@/\s]+@([^:/\s]+):(.+)$/;
const TIMED_OUT = `timed out after ${String(NETWORK_TIMEOUT_MS / 1000)} seconds`;

export interface Manifest {
  marketplace: string;
  plugin: string;
}

export function skillsSource(context: SetupContext): string {
  return (
    value(context.env, 'FACTORYDECK_SKILLS_SOURCE') ?? DEFAULT_SKILLS_SOURCE
  );
}

export function sourceKey(source: string): string {
  const trimmed = source.trim();
  const shorthand = GITHUB_SHORTHAND.exec(trimmed);
  let key: string;
  if (shorthand?.[1] !== undefined) key = `github.com/${shorthand[1]}`;
  else {
    const scp = SCP_LIKE.exec(trimmed);
    key =
      scp?.[1] !== undefined && scp[2] !== undefined
        ? `${scp[1]}/${scp[2]}`
        : trimmed
            .replace(/^[a-z][a-z0-9+.-]*:\/\//i, '')
            .replace(/^[^@/]+@/, '');
  }
  return withoutTrailingSlashes(
    withoutTrailingSlashes(key).replace(/\.git$/i, ''),
  ).toLowerCase();
}

class Deadline {
  readonly #end: number;
  readonly #context: SetupContext;

  constructor(context: SetupContext) {
    this.#context = context;
    this.#end = context.now() + NETWORK_TIMEOUT_MS;
  }

  get spent(): boolean {
    return this.#end - this.#context.now() <= 0;
  }

  async run(program: string, args: string[]): Promise<CommandResult> {
    const timeoutMs = this.#end - this.#context.now();
    if (timeoutMs <= 0) return { failure: TIMED_OUT };
    const result = await this.#context.run(program, args, { timeoutMs });
    return 'failure' in result && result.failure.startsWith('timed out')
      ? { failure: TIMED_OUT }
      : result;
  }

  async ok(program: string, args: string[]): Promise<CommandResult> {
    const result = await this.run(program, args);
    const error = errorOf(result);
    if (error !== undefined) throw new Error(error);
    return result;
  }
}

function parsed(result: CommandResult): unknown {
  if (!('stdout' in result)) return undefined;
  try {
    return JSON.parse(result.stdout);
  } catch {
    return undefined;
  }
}

function text(body: unknown, name: string): string | undefined {
  if (typeof body !== 'object' || body === null) return undefined;
  const found: unknown = Reflect.get(body, name);
  return typeof found === 'string' ? found : undefined;
}

function list(body: unknown, name?: string): unknown[] {
  const found: unknown =
    name === undefined
      ? body
      : typeof body === 'object' && body !== null
        ? Reflect.get(body, name)
        : undefined;
  return Array.isArray(found) ? found : [];
}

interface AgentPlugins {
  marketplaces: (deadline: Deadline) => Promise<Map<string, string>>;
  installed: (deadline: Deadline, id: string) => Promise<string | undefined>;
  refresh: string[];
  install: (installed: boolean) => string[];
}

const CLAUDE_PLUGINS: AgentPlugins = {
  marketplaces: async (deadline) => {
    const body = parsed(
      await deadline.ok('claude', ['plugin', 'marketplace', 'list', '--json']),
    );
    const found = new Map<string, string>();
    for (const item of list(body)) {
      const name = text(item, 'name');
      const where =
        text(item, 'repo') ?? text(item, 'url') ?? text(item, 'path');
      if (name !== undefined && where !== undefined) found.set(name, where);
    }
    return found;
  },
  installed: async (deadline, id) => {
    const body = parsed(
      await deadline.run('claude', ['plugin', 'list', '--json']),
    );
    const entry = list(body).find(
      (item) => text(item, 'id') === id && text(item, 'scope') === 'user',
    );
    return text(entry, 'version');
  },
  refresh: ['marketplace', 'update'],
  install: (installed) => (installed ? ['update'] : ['install']),
};

const CODEX_PLUGINS: AgentPlugins = {
  marketplaces: async (deadline) => {
    const body = parsed(
      await deadline.ok('codex', ['plugin', 'marketplace', 'list', '--json']),
    );
    const found = new Map<string, string>();
    for (const item of list(body, 'marketplaces')) {
      const name = text(item, 'name');
      const source =
        typeof item === 'object' && item !== null
          ? text(Reflect.get(item, 'marketplaceSource'), 'source')
          : undefined;
      if (name !== undefined && source !== undefined) found.set(name, source);
    }
    return found;
  },
  installed: async (deadline, id) => {
    // Without a marketplace, Codex also asks its remote ones, which can take
    // minutes.
    const marketplace = id.slice(id.lastIndexOf('@') + 1);
    const args = ['plugin', 'list', '--marketplace', marketplace, '--json'];
    const body = parsed(await deadline.run('codex', args));
    const entry = list(body, 'installed').find(
      (item) => text(item, 'pluginId') === id,
    );
    return text(entry, 'version');
  },
  refresh: ['marketplace', 'upgrade'],
  install: () => ['add'],
};

function cloneUrl(source: string): { url: string; ref: string | undefined } {
  const shorthand = GITHUB_SHORTHAND.exec(source);
  if (shorthand?.[1] === undefined) return { url: source, ref: undefined };
  return { url: `https://github.com/${shorthand[1]}.git`, ref: shorthand[2] };
}

async function isDirectory(folder: string): Promise<boolean> {
  try {
    return (await stat(folder)).isDirectory();
  } catch {
    return false;
  }
}

async function manifestIn(folder: string): Promise<Manifest> {
  const file = path.join(folder, '.claude-plugin', 'marketplace.json');
  let body: unknown;
  try {
    body = JSON.parse(await readFile(file, 'utf8'));
  } catch {
    throw new Error(
      'the source has no readable .claude-plugin/marketplace.json',
    );
  }
  const marketplace = text(body, 'name');
  const plugin = text(list(body, 'plugins')[0], 'name');
  if (marketplace === undefined || plugin === undefined) {
    throw new Error('the source manifest names no marketplace or no plugin');
  }
  return { marketplace, plugin };
}

export async function readManifest(
  context: SetupContext,
  source: string,
): Promise<Manifest | { error: string }> {
  try {
    const local = path.resolve(context.home, source);
    if (await isDirectory(local)) return await manifestIn(local);
    const folder = path.join(
      context.home,
      '.cache',
      'factorydeck',
      'skills-source',
    );
    await rm(folder, { recursive: true, force: true });
    await mkdir(path.dirname(folder), { recursive: true });
    const { url, ref } = cloneUrl(source);
    const branch = ref === undefined ? [] : ['--branch', ref];
    await new Deadline(context).ok('git', [
      'clone',
      '--quiet',
      '--depth',
      '1',
      ...branch,
      url,
      folder,
    ]);
    return await manifestIn(folder);
  } catch (error) {
    return { error: error instanceof Error ? error.message : String(error) };
  }
}

export function pluginId(manifest: Manifest): string {
  return `${manifest.plugin}@${manifest.marketplace}`;
}

export type SkillsResult = { version: string } | { leftOut: true };

interface Wanted {
  source: string;
  manifest: Manifest;
  known: { version: string | undefined };
}

async function installSkills(
  agent: Agent,
  plugins: AgentPlugins,
  deadline: Deadline,
  { source, manifest, known }: Wanted,
): Promise<string | undefined> {
  const { program } = agent;
  const id = pluginId(manifest);
  known.version = await plugins.installed(deadline, id);
  const marketplaces = await plugins.marketplaces(deadline);
  const current = marketplaces.get(manifest.marketplace);
  const replaced =
    current !== undefined && sourceKey(current) !== sourceKey(source);
  if (replaced) {
    await deadline.ok(program, [
      'plugin',
      'marketplace',
      'remove',
      manifest.marketplace,
    ]);
    known.version = undefined;
  }
  if (current !== undefined && !replaced) {
    await deadline.ok(program, [
      'plugin',
      ...plugins.refresh,
      manifest.marketplace,
    ]);
  } else {
    await deadline.ok(program, ['plugin', 'marketplace', 'add', source]);
  }
  if (replaced) known.version = await plugins.installed(deadline, id);
  await deadline.ok(program, [
    'plugin',
    ...plugins.install(known.version !== undefined),
    id,
  ]);
  return plugins.installed(deadline, id);
}

export interface SkillsSource {
  source: string;
  manifest: Manifest | { error: string };
  knownId: string | undefined;
}

export async function skillsFor(
  context: SetupContext,
  agent: Agent,
  { source, manifest, knownId }: SkillsSource,
): Promise<SkillsResult> {
  const plugins = agent.id === CLAUDE_CODE.id ? CLAUDE_PLUGINS : CODEX_PLUGINS;
  const deadline = new Deadline(context);
  const known: Wanted['known'] = { version: undefined };
  let error: string;
  if ('error' in manifest) error = manifest.error;
  else {
    try {
      const wanted = { source, manifest, known };
      const version = await installSkills(agent, plugins, deadline, wanted);
      if (version !== undefined) return { version };
      error = 'the plugin is not listed as installed';
    } catch (caught) {
      error = caught instanceof Error ? caught.message : String(caught);
    }
  }
  const id = 'error' in manifest ? knownId : pluginId(manifest);
  const kept =
    id === undefined
      ? undefined
      : ((await plugins.installed(deadline, id)) ??
        (deadline.spent ? known.version : undefined));
  if (kept === undefined) {
    context.out(`Could not install the skills for ${agent.name}: ${error}`);
    return { leftOut: true };
  }
  context.out(
    `Could not update the skills for ${agent.name}: ${error}; keeping ${kept}.`,
  );
  return { version: kept };
}
