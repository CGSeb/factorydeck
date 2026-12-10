import { randomBytes } from 'node:crypto';
import type { Context } from '../context.ts';
import { type ServerEntry, readCredentials } from '../credentials.ts';
import { credentialsPath } from '../home.ts';
import { runnerTokenSetup, urlOrigin } from '../runner-token.ts';
import { findAgents } from './agents.ts';
import { ClonePool } from './clones.ts';
import { claims } from './claims.ts';
import { halfSetJira, heartbeats } from './heartbeats.ts';
import type { RunnerOptions } from './options.ts';
import { type Runner, type RunnerLogin, stopJobs } from './runner-state.ts';
import { useSecretValues } from './texts.ts';

export { HEARTBEAT_PATH } from './heartbeats.ts';
export const WINDOWS_REFUSAL =
  'Runners run on Linux or macOS: use WSL, a container or a virtual machine.';
export const RUNNER_WARNING =
  'A runner lets coding agents run every command without asking for permission. Run it only in a container or a virtual machine.';
const INSTANCE_BYTES = 18;

type Login =
  { origin: string; login: RunnerLogin } | { code: number; lines: string[] };

function storedLogin(origin: string, entry: ServerEntry): Login {
  return {
    origin,
    login: {
      token: entry.token,
      machine: entry.machine,
      runnerName: undefined,
    },
  };
}

function byCodeUnit(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

function loginOf(
  only: string | undefined,
  servers: Record<string, ServerEntry>,
): Login {
  if (only !== undefined) {
    const entry = servers[only];
    if (entry !== undefined) return storedLogin(only, entry);
    return {
      code: 1,
      lines: [`Not logged in to ${only}. Run factorydeck login ${only}.`],
    };
  }
  const origins = Object.keys(servers).sort(byCodeUnit);
  const [origin] = origins;
  const entry = origin === undefined ? undefined : servers[origin];
  if (origin !== undefined && entry !== undefined && origins.length === 1) {
    return storedLogin(origin, entry);
  }
  if (origins.length === 0) {
    return { code: 1, lines: ['Not logged in. Run factorydeck login <url>.'] };
  }
  return {
    code: 2,
    lines: [
      'Several instances: run factorydeck runner start <url>.',
      ...origins,
    ],
  };
}

async function runUntilStopped(runner: Runner): Promise<number> {
  const { output } = runner.context;
  await Promise.all([heartbeats(runner), claims(runner)]);
  if (runner.fatal !== undefined) {
    await stopJobs(runner, 'drop');
    output.err(runner.fatal);
    return 1;
  }
  await stopJobs(runner, 'stopped');
  output.out('Runner stopped.');
  return 0;
}

function newRunner(
  login: { origin: string; login: RunnerLogin },
  found: { agents: string[]; options: RunnerOptions },
  context: Context,
  halt: AbortController,
): Runner {
  return {
    ...login,
    ...found,
    instance: randomBytes(INSTANCE_BYTES).toString('base64url'),
    context,
    halt,
    fatal: undefined,
    connected: false,
    outages: 0,
    unreachable: false,
    canClaim: false,
    jobs: new Map(),
    wake: new AbortController(),
    woken: false,
    shown: new Set(),
    clones: new ClonePool(found.options.slots),
    blocked: new Map(),
  };
}

async function chosenLogin(
  only: string | undefined,
  context: Context,
): Promise<Login> {
  const setup = runnerTokenSetup(context.env, context.hostname);
  if (setup.kind === 'refused') return { code: 2, lines: [setup.message] };
  const fromEnv =
    only === undefined ? urlOrigin(context.env) : { origin: only };
  if ('message' in fromEnv) return { code: 2, lines: [fromEnv.message] };
  const target = fromEnv.origin;
  if (setup.kind === 'token' && target === setup.origin) {
    const { token, name } = setup;
    return {
      origin: setup.origin,
      login: { token, machine: name, runnerName: name },
    };
  }
  const { servers } = await readCredentials(credentialsPath(context));
  return loginOf(target, servers);
}

export async function runnerStart(
  only: string | undefined,
  options: RunnerOptions,
  context: Context,
  given?: string[],
): Promise<number> {
  if (context.platform === 'win32') {
    context.output.err(WINDOWS_REFUSAL);
    return 2;
  }
  const halt = new AbortController();
  context.onStop(() => halt.abort());
  const login = await chosenLogin(only, context);
  if (halt.signal.aborted) {
    context.output.out('Runner stopped.');
    return 0;
  }
  if ('code' in login) {
    for (const line of login.lines) context.output.err(line);
    return login.code;
  }
  const agents = given ?? (await findAgents(context.env['PATH'], context.cwd));
  useSecretValues(context.env);
  context.output.err(RUNNER_WARNING);
  const jira = halfSetJira(context.env);
  if (jira !== undefined) context.output.err(jira);
  return runUntilStopped(newRunner(login, { agents, options }, context, halt));
}
