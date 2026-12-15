import { compareText } from '../../../src/text/compare.ts';
import type { Context } from '../context.ts';
import { cliHome } from '../home.ts';
import { startPush } from '../push/background.ts';
import { runnerTokenEnv, runnerTokenRefused } from '../runner-token.ts';
import type { ClonePool } from './clones.ts';
import { Job } from './job.ts';
import type { ClaimedRun } from './job-plan.ts';
import type { RunnerOptions } from './options.ts';

export interface RunnerLogin {
  token: string;
  machine: string;
  runnerName: string | undefined;
}

export interface Runner {
  origin: string;
  login: RunnerLogin;
  agents: string[];
  options: RunnerOptions;
  instance: string;
  context: Context;
  halt: AbortController;
  fatal: string | undefined;
  connected: boolean;
  outages: number;
  unreachable: boolean;
  canClaim: boolean;
  jobs: Map<number, Job>;
  wake: AbortController;
  woken: boolean;
  shown: Set<string>;
  clones: ClonePool;
  blocked: Map<string, number>;
}

export function untilAborted(signal: AbortSignal): Promise<void> {
  if (signal.aborted) return Promise.resolve();
  return new Promise((resolve) => {
    signal.addEventListener('abort', () => resolve(), { once: true });
  });
}

export function wakeClaims(runner: Runner): void {
  runner.woken = true;
  runner.wake.abort();
}

export function blockClaims(
  runner: Runner,
  agent: string,
  until: number,
): void {
  if (until > (runner.blocked.get(agent) ?? -Infinity)) {
    runner.blocked.set(agent, until);
  }
}

export function blockedAgents(runner: Runner): string[] {
  const now = runner.context.now();
  return [...runner.blocked]
    .filter(([, until]) => until > now)
    .map(([agent]) => agent)
    .sort(compareText);
}

export function haltRunner(runner: Runner, fatal: string): void {
  runner.fatal ??= fatal;
  runner.halt.abort();
}

export function cannotReach(runner: Runner): void {
  if (runner.unreachable) return;
  runner.unreachable = true;
  runner.context.output.err(`Could not reach ${runner.origin}, retrying.`);
}

export function showOnce(runner: Runner, line: string): void {
  if (runner.shown.has(line)) return;
  runner.shown.add(line);
  runner.context.output.err(line);
}

function agentEnv(runner: Runner): Record<string, string | undefined> {
  const { env } = runner.context;
  const { token, runnerName } = runner.login;
  if (runnerName === undefined) return env;
  return {
    ...env,
    ...runnerTokenEnv({ origin: runner.origin, token, name: runnerName }),
  };
}

export function refusedLogin(runner: Runner): string {
  return runner.login.runnerName === undefined
    ? `Run factorydeck login ${runner.origin}`
    : runnerTokenRefused(runner.origin);
}

export function startJob(runner: Runner, run: ClaimedRun): void {
  const { context } = runner;
  const job = Job.start(run, {
    origin: runner.origin,
    token: runner.login.token,
    runner: runner.login.runnerName,
    http: { fetch: context.fetch, timeoutMs: context.runnerTimeoutMs },
    env: agentEnv(runner),
    homedir: context.homedir,
    cliHome: cliHome(context),
    clones: runner.clones,
    now: context.now,
    sleep: context.sleep,
    startPush: () => startPush(runner.origin, context),
    blockClaims: (agent, until) => blockClaims(runner, agent, until),
    out: context.output.out,
    err: context.output.err,
  });
  runner.jobs.set(run.id, job);
  void job.done
    .catch(() => undefined)
    .then(() => {
      runner.jobs.delete(run.id);
      wakeClaims(runner);
    });
}

export function stopJobs(
  runner: Runner,
  reason: 'stopped' | 'drop',
): Promise<void[]> {
  const jobs = [...runner.jobs.values()];
  for (const job of jobs) job.stop(reason, true);
  return Promise.all(jobs.map((job) => job.done));
}
