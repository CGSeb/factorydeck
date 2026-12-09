import { type Answer, errorOf, request } from '../http.ts';
import { CLI_VERSION } from '../version.ts';
import { outageWaitSeconds } from './backoff.ts';
import { isOutage } from './run-api.ts';
import {
  type Runner,
  cannotReach,
  haltRunner,
  refusedLogin,
  wakeClaims,
} from './runner-state.ts';

export const HEARTBEAT_PATH = '/api/cli/runner/heartbeat';
const DEFAULT_HEARTBEAT_SECONDS = 30;
const MIN_HEARTBEAT_SECONDS = 5;
const MAX_HEARTBEAT_SECONDS = 300;

function heartbeatSeconds(body: unknown): number {
  if (typeof body !== 'object' || body === null) {
    return DEFAULT_HEARTBEAT_SECONDS;
  }
  const seconds = 'heartbeatSeconds' in body ? body.heartbeatSeconds : null;
  return typeof seconds === 'number' &&
    Number.isInteger(seconds) &&
    seconds >= MIN_HEARTBEAT_SECONDS &&
    seconds <= MAX_HEARTBEAT_SECONDS
    ? seconds
    : DEFAULT_HEARTBEAT_SECONDS;
}

function runIdsOf(body: unknown, field: 'cancel' | 'drop'): number[] {
  if (typeof body !== 'object' || body === null || !(field in body)) return [];
  const value: unknown = Reflect.get(body, field);
  if (!Array.isArray(value)) return [];
  return (value as unknown[]).filter((id) => typeof id === 'number');
}

function failureOf(runner: Runner, status: number, body: unknown): string {
  const { origin } = runner;
  if (status === 401) return refusedLogin(runner);
  if (status === 404) {
    return `${origin} does not accept runners. Update the instance.`;
  }
  const error = errorOf(body) ?? '';
  if ((status === 400 || status === 409) && error.trim() !== '') return error;
  return `Unexpected answer from ${origin} (HTTP ${String(status)}).`;
}

type Env = Record<string, string | undefined>;

function isSet(env: Env, name: string): boolean {
  return (env[name] ?? '').trim() !== '';
}

export function trackersOf(env: Env): string[] {
  const jira = isSet(env, 'JIRA_EMAIL') && isSet(env, 'JIRA_API_TOKEN');
  return [
    ...(jira ? ['jira'] : []),
    ...(isSet(env, 'LINEAR_API_KEY') ? ['linear'] : []),
  ];
}

export function halfSetJira(env: Env): string | undefined {
  const email = isSet(env, 'JIRA_EMAIL');
  const token = isSet(env, 'JIRA_API_TOKEN');
  if (email === token) return undefined;
  return email
    ? 'JIRA_EMAIL is set without JIRA_API_TOKEN: this runner takes no Jira jobs.'
    : 'JIRA_API_TOKEN is set without JIRA_EMAIL: this runner takes no Jira jobs.';
}

function connectedLines(runner: Runner): string[] {
  const { agents, options } = runner;
  const agentList = agents.length === 0 ? 'none' : agents.join(', ');
  const labels =
    options.labels.length === 0
      ? ''
      : ` · Labels: ${options.labels.join(', ')}`;
  const found = trackersOf(runner.context.env);
  const trackers = found.length === 0 ? '' : ` · Trackers: ${found.join(', ')}`;
  return [
    `Runner ${runner.login.machine} connected to ${runner.origin}`,
    `Agents: ${agentList} · Slots: ${String(options.slots)}${labels}${trackers}`,
    'Waiting for jobs.',
  ];
}

function heartbeat(runner: Runner): Promise<Answer> {
  const { context, options } = runner;
  const http = { fetch: context.fetch, timeoutMs: context.runnerTimeoutMs };
  return request(http, `${runner.origin}${HEARTBEAT_PATH}`, {
    method: 'POST',
    token: runner.login.token,
    runner: runner.login.runnerName,
    signal: runner.halt.signal,
    body: {
      instance: runner.instance,
      ...(runner.connected ? {} : { start: true }),
      version: CLI_VERSION,
      agents: runner.agents,
      labels: options.labels,
      trackers: trackersOf(context.env),
      slots: options.slots,
      runs: [...runner.jobs.keys()],
    },
  });
}

function outageWait(runner: Runner): number {
  cannotReach(runner);
  const wait = outageWaitSeconds(runner.outages);
  runner.outages += 1;
  return wait;
}

function followOrders(runner: Runner, body: unknown): void {
  for (const id of runIdsOf(body, 'drop')) runner.jobs.get(id)?.stop('drop');
  for (const id of runIdsOf(body, 'cancel')) {
    runner.jobs.get(id)?.stop('cancelled');
  }
}

function connectedWait(runner: Runner, body: unknown): number {
  const { out } = runner.context.output;
  if (!runner.connected) {
    for (const line of connectedLines(runner)) out(line);
  } else if (runner.unreachable) {
    out('Connected again.');
  }
  runner.connected = true;
  runner.outages = 0;
  runner.unreachable = false;
  followOrders(runner, body);
  if (!runner.canClaim) {
    runner.canClaim = true;
    wakeClaims(runner);
  }
  return heartbeatSeconds(body);
}

function waitAfter(runner: Runner, answer: Answer): number | undefined {
  if (!answer.reached || isOutage(answer.status)) return outageWait(runner);
  if (answer.status === 200) return connectedWait(runner, answer.body);
  haltRunner(runner, failureOf(runner, answer.status, answer.body));
  return undefined;
}

export async function heartbeats(runner: Runner): Promise<void> {
  const { context, halt } = runner;
  while (!halt.signal.aborted) {
    const answer = await heartbeat(runner);
    if (halt.signal.aborted) return;
    const waitSeconds = waitAfter(runner, answer);
    if (waitSeconds === undefined) return;
    await context.sleep(waitSeconds * 1000, halt.signal);
  }
}
