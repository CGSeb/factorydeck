import { mkdir, mkdtemp, rename, rm, symlink } from 'node:fs/promises';
import path from 'node:path';
import {
  type AgentCli,
  AGENT_CLIS,
  agentClisBin,
  agentClisRoot,
  brandedVersion,
  compareVersions,
  discard,
  entries,
  exists,
  imageExecutable,
  stableVersion,
} from './agent-cli-copies.ts';
import type { Agent } from './agents.ts';
import type { CommandResult, SetupContext } from './context.ts';

export const UPDATE_BUDGET_MS = 60_000;
export const PROBE_TIMEOUT_MS = 5_000;
const STAGING = '.staging-';

type Reason =
  | 'lookup failed'
  | 'invalid version'
  | 'install failed'
  | 'verification failed'
  | 'activation failed'
  | 'timed out after 60 seconds';

class UpdateFailure extends Error {
  readonly reason: Reason;

  constructor(reason: Reason) {
    super(reason);
    this.reason = reason;
  }
}

interface Copy {
  version: string;
  executable: string;
  privateFolder: string | undefined;
}

interface Baseline {
  image: Copy | undefined;
  current: Copy | undefined;
  kept: Copy | undefined;
}

class CliUpdate {
  readonly #context: SetupContext;
  readonly #cli: AgentCli;
  readonly #folder: string;
  readonly #deadline: number;
  #current: Copy | undefined;

  constructor(context: SetupContext, cli: AgentCli) {
    this.#context = context;
    this.#cli = cli;
    this.#folder = path.join(agentClisRoot(context.home), cli.agent.id);
    this.#deadline = context.now() + UPDATE_BUDGET_MS;
  }

  get #program(): string {
    return this.#cli.agent.program;
  }

  #remaining(): number {
    return this.#deadline - this.#context.now();
  }

  async #run(program: string, args: string[]): Promise<CommandResult> {
    const remaining = this.#remaining();
    if (remaining <= 0) throw new UpdateFailure('timed out after 60 seconds');
    const result = await this.#context.run(program, args, {
      timeoutMs: remaining,
    });
    if ('failure' in result && this.#remaining() <= 0) {
      throw new UpdateFailure('timed out after 60 seconds');
    }
    return result;
  }

  async #probe(file: string): Promise<string | undefined> {
    if (this.#remaining() <= 0) return undefined;
    const result = await this.#context.run(file, ['--version'], {
      timeoutMs: Math.min(PROBE_TIMEOUT_MS, this.#remaining()),
    });
    return brandedVersion(this.#cli, result);
  }

  async #privateCopies(): Promise<Copy[]> {
    const names = await entries(this.#folder);
    for (const name of names.filter((entry) => entry.startsWith(STAGING))) {
      await discard(path.join(this.#folder, name));
    }
    return names
      .flatMap((name) => {
        const version = stableVersion(name);
        if (version === undefined) return [];
        const privateFolder = path.join(this.#folder, name);
        return [
          {
            version,
            privateFolder,
            executable: path.join(privateFolder, 'bin', this.#program),
          },
        ];
      })
      .sort((a, b) => compareVersions(b.version, a.version));
  }

  async #imageCopy(): Promise<Copy | undefined> {
    const image = await imageExecutable(this.#context, this.#program);
    const version = image === undefined ? undefined : await this.#probe(image);
    return image === undefined || version === undefined
      ? undefined
      : { version, executable: image, privateFolder: undefined };
  }

  async #baseline(): Promise<Baseline> {
    const image = await this.#imageCopy();
    const copies = await this.#privateCopies();
    let own: Copy | undefined;
    for (const copy of copies) {
      if ((await this.#probe(copy.executable)) === copy.version) {
        own = copy;
        break;
      }
    }
    const current =
      own === undefined ||
      (image !== undefined && compareVersions(image.version, own.version) >= 0)
        ? image
        : own;
    const kept =
      current?.privateFolder === undefined
        ? copies.find(
            (copy) =>
              current === undefined ||
              compareVersions(copy.version, current.version) > 0,
          )
        : current;
    return { image, current, kept };
  }

  get #link(): string {
    return path.join(agentClisBin(this.#context.home), this.#program);
  }

  async #selectBaseline({ image, current }: Baseline): Promise<void> {
    try {
      await this.#select(current);
      return;
    } catch {
      await discard(this.#link);
    }
    this.#current = (await exists(this.#link)) ? undefined : image;
    if (this.#current !== current) throw new UpdateFailure('activation failed');
  }

  async #select(copy: Copy | undefined): Promise<void> {
    const bin = agentClisBin(this.#context.home);
    const link = this.#link;
    await mkdir(bin, { recursive: true });
    if (copy === undefined) {
      await rm(link, { force: true });
      return;
    }
    const next = path.join(bin, `.${this.#program}-${String(process.pid)}`);
    await rm(next, { force: true });
    await symlink(copy.executable, next);
    await rename(next, link);
  }

  async #keepOnly(copy: Copy | undefined): Promise<void> {
    for (const name of await entries(this.#folder)) {
      const folder = path.join(this.#folder, name);
      if (stableVersion(name) === undefined || folder === copy?.privateFolder) {
        continue;
      }
      await discard(folder);
    }
  }

  async #latest(cache: string): Promise<string> {
    const result = await this.#run('npm', [
      'view',
      this.#cli.npmPackage,
      'dist-tags.latest',
      '--cache',
      cache,
    ]);
    if ('failure' in result || result.code !== 0) {
      throw new UpdateFailure('lookup failed');
    }
    const version = stableVersion(result.stdout.trim());
    if (version === undefined) throw new UpdateFailure('invalid version');
    return version;
  }

  async #verify(executable: string, version: string): Promise<void> {
    const result = await this.#run(executable, ['--version']);
    if (brandedVersion(this.#cli, result) !== version) {
      throw new UpdateFailure('verification failed');
    }
  }

  async #temporaryFolder(): Promise<string> {
    try {
      await mkdir(this.#folder, { recursive: true });
      return await mkdtemp(path.join(this.#folder, STAGING));
    } catch {
      throw new UpdateFailure('install failed');
    }
  }

  async #install(version: string, cache: string): Promise<Copy> {
    const staging = await this.#temporaryFolder();
    try {
      const installed = await this.#run('npm', [
        'install',
        '--global',
        '--prefix',
        staging,
        '--cache',
        cache,
        '--no-audit',
        '--no-fund',
        '--no-update-notifier',
        '--loglevel=error',
        `${this.#cli.npmPackage}@${version}`,
      ]);
      if ('failure' in installed || installed.code !== 0) {
        throw new UpdateFailure('install failed');
      }
      await this.#verify(path.join(staging, 'bin', this.#program), version);
      const privateFolder = path.join(this.#folder, version);
      try {
        await rm(privateFolder, { recursive: true, force: true });
        await rename(staging, privateFolder);
      } catch {
        throw new UpdateFailure('activation failed');
      }
      return {
        version,
        privateFolder,
        executable: path.join(privateFolder, 'bin', this.#program),
      };
    } finally {
      await discard(staging);
    }
  }

  async #activate(copy: Copy): Promise<void> {
    try {
      await this.#verify(copy.executable, copy.version);
      await this.#select(copy);
    } catch (error) {
      if (copy.privateFolder !== undefined) {
        await discard(copy.privateFolder);
      }
      if (error instanceof UpdateFailure) throw error;
      throw new UpdateFailure('activation failed');
    }
  }

  async #prepare(): Promise<Copy | undefined> {
    const baseline = await this.#baseline();
    this.#current = baseline.current;
    await this.#selectBaseline(baseline);
    await this.#keepOnly(baseline.kept);
    return this.#current;
  }

  async update(): Promise<boolean> {
    const name = `${this.#cli.agent.name} CLI`;
    let cache: string | undefined;
    try {
      const current = await this.#prepare();
      cache = await this.#temporaryFolder();
      const latest = await this.#latest(cache);
      if (
        current !== undefined &&
        compareVersions(latest, current.version) <= 0
      ) {
        this.#context.out(`${name} unchanged at ${current.version}.`);
        return true;
      }
      const installed = await this.#install(latest, cache);
      await this.#activate(installed);
      await this.#keepOnly(installed);
      this.#context.out(
        current === undefined
          ? `${name} installed ${latest}.`
          : `${name} updated from ${current.version} to ${latest}.`,
      );
      return true;
    } catch (error) {
      const current = this.#current;
      const reason =
        error instanceof UpdateFailure ? error.reason : 'activation failed';
      const kept =
        current === undefined
          ? 'Agent unavailable.'
          : `Keeping ${current.version}.`;
      this.#context.err(`Could not update ${name} (${reason}). ${kept}`);
      return current !== undefined;
    } finally {
      if (cache !== undefined) await discard(cache);
    }
  }
}

export async function updateAgentClis(
  context: SetupContext,
): Promise<Set<Agent>> {
  const working = new Set<Agent>();
  for (const cli of AGENT_CLIS) {
    if (await new CliUpdate(context, cli).update()) working.add(cli.agent);
  }
  return working;
}
