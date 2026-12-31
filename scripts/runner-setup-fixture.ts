import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach } from 'vitest';
import type {
  CommandResult,
  RunOptions,
  SetupContext,
} from './runner-setup/context.ts';

export const OK: CommandResult = { code: 0, stdout: '', stderr: '' };

export function failed(stderr: string, code = 1): CommandResult {
  return { code, stdout: '', stderr: `${stderr}\n` };
}

type Reply = (
  args: string[],
  options: RunOptions,
) => CommandResult | Promise<CommandResult>;

interface Marketplace {
  name: string;
  source: string;
}

export const PACKAGES = {
  claude: '@anthropic-ai/claude-code',
  codex: '@openai/codex',
} as const;

export function branded(program: 'claude' | 'codex', version: string): string {
  return program === 'claude'
    ? `${version} (Claude Code)`
    : `codex-cli ${version}`;
}

export function fakeCli(output: string, code = 0): string {
  return `#!/bin/sh\necho '${output}'\nexit ${String(code)}\n`;
}

export async function writeCli(file: string, content: string): Promise<void> {
  await mkdir(path.dirname(file), { recursive: true });
  await writeFile(file, content, { mode: 0o755 });
}

export class FakeAgent {
  marketplaces: Marketplace[] = [];
  installed = new Map<string, string>();
  latest = '0.30.0';

  readonly program: 'claude' | 'codex';

  constructor(program: 'claude' | 'codex') {
    this.program = program;
  }

  marketplaceList(): string {
    if (this.program === 'claude') {
      return JSON.stringify(
        this.marketplaces.map(({ name, source }) =>
          source.includes('://') || source.includes('@')
            ? { name, source: 'git', url: source }
            : { name, source: 'github', repo: source },
        ),
      );
    }
    return JSON.stringify({
      marketplaces: this.marketplaces.map(({ name, source }) => ({
        name,
        marketplaceSource: { sourceType: 'git', source },
      })),
    });
  }

  pluginList(): string {
    const entries = [...this.installed].map(([id, version]) =>
      this.program === 'claude'
        ? { id, version, scope: 'user' }
        : { pluginId: id, version, installed: true },
    );
    return JSON.stringify(
      this.program === 'claude' ? entries : { installed: entries },
    );
  }
}

export class SetupTest {
  root = '';
  home = '';
  image = '';
  latest: Record<string, string> = {
    [PACKAGES.claude]: '2.1.0',
    [PACKAGES.codex]: '0.100.0',
  };
  calls: string[] = [];
  inputs: string[] = [];
  out: string[] = [];
  err: string[] = [];
  env: Record<string, string | undefined> = {};
  hostname = 'container-1';
  hostHostnameFile = '';
  clock = 0;
  manifest = { name: 'factorydeck', plugin: 'factorydeck-skills' };
  replies = new Map<string, Reply>();
  claude = new FakeAgent('claude');
  codex = new FakeAgent('codex');

  context(): SetupContext {
    return {
      env: this.env,
      home: this.home,
      hostname: this.hostname,
      hostHostnameFile: this.hostHostnameFile,
      run: (program, args, options = {}) => this.#run(program, args, options),
      out: (line) => this.out.push(line),
      err: (line) => this.err.push(line),
      now: () => this.clock,
    };
  }

  reply(prefix: string, reply: Reply | CommandResult): void {
    this.replies.set(prefix, typeof reply === 'function' ? reply : () => reply);
  }

  async #run(
    program: string,
    args: string[],
    options: RunOptions,
  ): Promise<CommandResult> {
    const line = [program, ...args].join(' ');
    this.calls.push(
      line.replaceAll(this.home, '~').replaceAll(this.root, '<root>'),
    );
    if (options.input !== undefined) this.inputs.push(options.input);
    const matches = [...this.replies.keys()].filter((prefix) =>
      line.startsWith(prefix),
    );
    const longest = matches.sort((a, b) => b.length - a.length)[0];
    if (longest !== undefined) {
      return (this.replies.get(longest) ?? (() => OK))(args, options);
    }
    if (path.isAbsolute(program) && args[0] === '--version') {
      return this.#version(program, options);
    }
    if (program === 'npm') return this.#npm(args);
    if (program === 'git' && args[0] === 'clone') return this.#clone(args);
    if (program === 'claude') return this.#agent(this.claude, args);
    if (program === 'codex') return this.#agent(this.codex, args);
    return OK;
  }

  async #version(program: string, options: RunOptions): Promise<CommandResult> {
    let content: string;
    try {
      content = await readFile(program, 'utf8');
    } catch {
      return { failure: `${program} was not found` };
    }
    if (content.includes('# hang')) {
      this.clock += options.timeoutMs ?? 0;
      return { failure: 'timed out' };
    }
    const output = /echo '([^']*)'/.exec(content)?.[1];
    if (output === undefined) return failed('cannot execute binary file', 126);
    const code = Number(/exit (\d+)/.exec(content)?.[1] ?? '0');
    return { code, stdout: `${output}\n`, stderr: '' };
  }

  async #npm(args: string[]): Promise<CommandResult> {
    const [command, given] = args;
    if (command === 'view') {
      const version = this.latest[given ?? ''];
      return version === undefined
        ? failed('npm error 404 Not Found')
        : { ...OK, stdout: `${version}\n` };
    }
    if (command !== 'install') return OK;
    const prefix = args[args.indexOf('--prefix') + 1] ?? '';
    const spec = args.at(-1) ?? '';
    const version = spec.slice(spec.lastIndexOf('@') + 1);
    const program = spec.startsWith(PACKAGES.claude) ? 'claude' : 'codex';
    await writeCli(
      path.join(prefix, 'bin', program),
      fakeCli(branded(program, version)),
    );
    return OK;
  }

  async #clone(args: string[]): Promise<CommandResult> {
    const folder = args.at(-1) ?? '';
    await writeManifest(folder, this.manifest.name, this.manifest.plugin);
    return OK;
  }

  #agent(agent: FakeAgent, args: string[]): CommandResult {
    const [, first, second, third] = args;
    if (first === 'marketplace') return this.#marketplace(agent, second, third);
    if (first === 'list') return { ...OK, stdout: agent.pluginList() };
    if (['install', 'update', 'add'].includes(first ?? '') && second) {
      agent.installed.set(second, agent.latest);
    }
    return OK;
  }

  #marketplace(
    agent: FakeAgent,
    action: string | undefined,
    target: string | undefined,
  ): CommandResult {
    if (action === 'list') return { ...OK, stdout: agent.marketplaceList() };
    if (action === 'add' && target !== undefined) {
      if (agent.marketplaces.some(({ name }) => name === this.manifest.name)) {
        return failed('already added from a different source');
      }
      agent.marketplaces.push({ name: this.manifest.name, source: target });
    }
    if (action === 'remove') {
      agent.marketplaces = agent.marketplaces.filter(
        ({ name }) => name !== target,
      );
      for (const id of agent.installed.keys()) {
        if (id.endsWith(`@${target ?? ''}`)) agent.installed.delete(id);
      }
    }
    return OK;
  }
}

export async function writeManifest(
  folder: string,
  name: string,
  plugin: string,
): Promise<void> {
  await mkdir(path.join(folder, '.claude-plugin'), { recursive: true });
  await writeFile(
    path.join(folder, '.claude-plugin', 'marketplace.json'),
    JSON.stringify({ name, plugins: [{ name: plugin, source: './' }] }),
  );
}

export const BASE_ENV = {
  FACTORYDECK_URL: 'https://deck.example.test',
  FACTORYDECK_RUNNER_TOKEN: 'fdr_example-runner-token',
};

export function setupTest(): SetupTest {
  const t = new SetupTest();
  let root = '';
  beforeEach(async () => {
    root = await mkdtemp(path.join(tmpdir(), 'runner-setup-'));
    Object.assign(t, new SetupTest());
    t.root = root;
    t.home = path.join(root, 'home');
    t.image = path.join(root, 'image');
    await writeCli(
      path.join(t.image, 'claude'),
      fakeCli(branded('claude', '2.1.0')),
    );
    await writeCli(
      path.join(t.image, 'codex'),
      fakeCli(branded('codex', '0.100.0')),
    );
    t.hostHostnameFile = path.join(root, 'host-hostname');
    await mkdir(t.home);
    t.env = { ...BASE_ENV, PATH: t.image };
  });
  afterEach(async () => {
    await rm(root, { recursive: true, force: true });
  });
  return t;
}
