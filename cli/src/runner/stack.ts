import { z } from 'zod';
import {
  type DockerPlace,
  detachedDocker,
  docker,
  lastLine,
  startDocker,
} from './docker.ts';
import { type Sleep, stopGroup } from './process-group.ts';
import { STACK_FAILURE, type StackConfig } from './stack-config.ts';

export const STACK_START_MS = 300_000;
export const DOWN_WAIT_MS = 120_000;
export const NO_DAEMON =
  "This runner has no Docker daemon: the project's test stack cannot start.";
export const NO_COMPOSE =
  "This runner has no Docker Compose: the project's test stack cannot start.";
const TEMPLATE = /\$\{([A-Za-z0-9][A-Za-z0-9_.-]*):([0-9]+)\}/g;
const RUNNER_VARIABLES = new Set(['FACTORYDECK_JOB_ID', 'FACTORYDECK_RUN_ID']);
const PUBLISHED = /:([0-9]+)$/;
const MAX_PORT = 65_535;
const LEFT_STACK = /^fd-run-([0-9]+)$/;

const containerSchema = z.object({
  Service: z.string(),
  State: z.unknown(),
  Health: z.unknown(),
});
const projectsSchema = z.array(z.object({ Name: z.string() }));

export type StackStart =
  | { status: 'ok'; env: Record<string, string> }
  | { status: 'failed'; failure: string }
  | { status: 'stopped' };

export interface StackPlace extends DockerPlace {
  now: () => number;
}

export function stackName(runId: number): string {
  return `fd-run-${String(runId)}`;
}

function stackFailure(reason: string): StackStart {
  return { status: 'failed', failure: `${STACK_FAILURE}: ${reason}` };
}

export async function dockerReady(
  place: DockerPlace,
): Promise<StackStart | undefined> {
  const info = await docker(['info'], place);
  if (info.status === 'stopped') return info;
  if (info.status === 'failed') return { status: 'failed', failure: NO_DAEMON };
  const compose = await docker(['compose', 'version'], place);
  if (compose.status === 'stopped') return compose;
  if (compose.status === 'failed') {
    return { status: 'failed', failure: NO_COMPOSE };
  }
  return undefined;
}

function jsonRows(text: string): unknown[] {
  try {
    const parsed: unknown = JSON.parse(text);
    return Array.isArray(parsed) ? parsed : [parsed];
  } catch {
    return text.split(/\r?\n/).flatMap((line): unknown[] => {
      try {
        return [JSON.parse(line)];
      } catch {
        return [];
      }
    });
  }
}

function readyServices(stdout: string): Set<string> {
  const ready = new Set<string>();
  for (const row of jsonRows(stdout.trim())) {
    const parsed = containerSchema.safeParse(row);
    if (!parsed.success) continue;
    const { Service, State, Health } = parsed.data;
    const health = typeof Health === 'string' ? Health : '';
    if (State === 'running' && (health === '' || health === 'healthy')) {
      ready.add(Service);
    }
  }
  return ready;
}

function serviceNames(stdout: string): string[] {
  const names = stdout.split(/\r?\n/).map((line) => line.trim());
  return names.filter((name) => name !== '');
}

function containerServices(stdout: string): string[] {
  return jsonRows(stdout.trim()).flatMap((row) => {
    const parsed = containerSchema.safeParse(row);
    return parsed.success ? [parsed.data.Service] : [];
  });
}

async function unhealthyService(
  compose: string[],
  place: DockerPlace,
): Promise<string> {
  const [config, ps] = await Promise.all([
    docker([...compose, 'config', '--services'], place),
    docker([...compose, 'ps', '-a', '--format', 'json'], place),
  ]);
  const psOut = ps.status === 'ok' ? ps.stdout : '';
  const ready = readyServices(psOut);
  const services =
    config.status === 'ok'
      ? serviceNames(config.stdout)
      : containerServices(psOut);
  return services.find((service) => !ready.has(service)) ?? 'the stack';
}

async function up(
  compose: string[],
  place: StackPlace,
): Promise<StackStart | undefined> {
  if (place.signal.aborted) return { status: 'stopped' };
  const startedAt = place.now();
  const started = startDocker([...compose, 'up', '-d', '--wait'], place);
  const stop = (): void => void stopGroup(started.group, place.sleep);
  place.signal.addEventListener('abort', stop, { once: true });
  const timer = new AbortController();
  let late = false;
  void place.sleep(STACK_START_MS, timer.signal).then(() => {
    if (timer.signal.aborted) return;
    late = true;
    stop();
  });
  const result = await started.result;
  timer.abort();
  place.signal.removeEventListener('abort', stop);
  if (result.status === 'stopped') return result;
  if (late || place.now() - startedAt >= STACK_START_MS) {
    const service = await unhealthyService(compose, place);
    if (place.signal.aborted) return { status: 'stopped' };
    return stackFailure(`${service} is not healthy after 5 min`);
  }
  if (result.status === 'failed') return stackFailure(result.error);
  return undefined;
}

function hostPort(stdout: string): string | undefined {
  const port = PUBLISHED.exec(lastLine(stdout))?.[1];
  if (port === undefined) return undefined;
  const value = Number(port);
  return value > 0 && value <= MAX_PORT ? String(value) : undefined;
}

class Ports {
  readonly #compose: string[];
  readonly #place: DockerPlace;
  readonly #known = new Map<string, string | undefined>();

  constructor(compose: string[], place: DockerPlace) {
    this.#compose = compose;
    this.#place = place;
  }

  async published(
    service: string,
    port: string,
  ): Promise<{ port: string | undefined } | { stopped: true }> {
    const key = `${service}:${port}`;
    if (this.#known.has(key)) return { port: this.#known.get(key) };
    const args = [...this.#compose, 'port', service, port];
    const answer = await docker(args, this.#place);
    if (answer.status === 'stopped') return { stopped: true };
    const found = answer.status === 'ok' ? hostPort(answer.stdout) : undefined;
    this.#known.set(key, found);
    return { port: found };
  }
}

async function resolvedValue(
  name: string,
  template: string,
  ports: Ports,
): Promise<StackStart | string> {
  let value = '';
  let from = 0;
  for (const match of template.matchAll(TEMPLATE)) {
    const [whole, service = '', port = ''] = match;
    const answer = await ports.published(service, port);
    if ('stopped' in answer) return { status: 'stopped' };
    const published = answer.port;
    if (published === undefined) {
      return stackFailure(`${whole} in ${name} is not a published port`);
    }
    value += `${template.slice(from, match.index)}127.0.0.1:${published}`;
    from = match.index + whole.length;
  }
  return value + template.slice(from);
}

async function resolved(
  compose: string[],
  env: [string, string][],
  place: DockerPlace,
): Promise<StackStart> {
  const ports = new Ports(compose, place);
  const values: Record<string, string> = {};
  for (const [name, template] of env) {
    if (RUNNER_VARIABLES.has(name)) continue;
    const value = await resolvedValue(name, template, ports);
    if (typeof value !== 'string') return value;
    values[name] = value;
  }
  return { status: 'ok', env: values };
}

export async function startStack(
  stack: StackConfig,
  name: string,
  place: StackPlace,
): Promise<StackStart> {
  const compose = ['compose', '-p', name, '-f', stack.file];
  const failed = await up(compose, place);
  if (failed !== undefined) return failed;
  return resolved(compose, stack.env, place);
}

async function removeStack(
  name: string,
  cwd: string,
  env: Record<string, string | undefined>,
): Promise<string | undefined> {
  try {
    return await detachedDocker(
      ['compose', '-p', name, 'down', '-v', '--remove-orphans'],
      cwd,
      env,
    );
  } catch (error) {
    return error instanceof Error ? error.message : String(error);
  }
}

export interface Removal {
  name: string;
  cwd: string;
  env: Record<string, string | undefined>;
  sleep: Sleep;
}

export type Removed =
  { status: 'removed' | 'cut' | 'late' } | { status: 'failed'; error: string };

export const DOWN_LATE = 'down did not end within 2 min';

export async function removeWithin(
  removal: Removal,
  ms: number,
  cut: AbortSignal,
): Promise<Removed> {
  const removed = removeStack(removal.name, removal.cwd, removal.env).then(
    (error): Removed =>
      error === undefined ? { status: 'removed' } : { status: 'failed', error },
  );
  const waiting = new AbortController();
  const signal = AbortSignal.any([waiting.signal, cut]);
  const result = await Promise.race([
    removed,
    removal
      .sleep(ms, signal)
      .then((): Removed => ({ status: cut.aborted ? 'cut' : 'late' })),
  ]);
  waiting.abort();
  return result;
}

function projectNames(stdout: string): string[] {
  try {
    const parsed = projectsSchema.safeParse(JSON.parse(stdout));
    return parsed.success ? parsed.data.map((project) => project.Name) : [];
  } catch {
    return [];
  }
}

export async function removeLeftStacks(
  held: (runId: number) => boolean,
  place: DockerPlace,
  err: (line: string) => void,
): Promise<void> {
  if ((place.env['DOCKER_HOST'] ?? '') !== '') return;
  const args = ['compose', 'ls', '-a', '--format', 'json'];
  const listed = await docker(args, place);
  if (listed.status !== 'ok') return;
  for (const name of projectNames(listed.stdout)) {
    const id = LEFT_STACK.exec(name)?.[1];
    if (id === undefined || held(Number(id))) continue;
    if (place.signal.aborted) return;
    const removal = {
      name,
      cwd: place.cwd,
      env: place.env,
      sleep: place.sleep,
    };
    const removed = await removeWithin(removal, DOWN_WAIT_MS, place.signal);
    const reason =
      removed.status === 'failed'
        ? removed.error
        : removed.status === 'late'
          ? DOWN_LATE
          : undefined;
    if (reason !== undefined) {
      err(`${name}: could not remove the test stack: ${reason}`);
    }
  }
}
