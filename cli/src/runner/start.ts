import { randomBytes } from 'node:crypto';
import type { Context } from '../context.ts';
import { type ServerEntry, readCredentials } from '../credentials.ts';
import { credentialsPath } from '../home.ts';
import { type Answer, errorOf, request } from '../http.ts';
import { CLI_VERSION } from '../version.ts';
import { findAgents } from './agents.ts';
import type { RunnerOptions } from './options.ts';

export const WINDOWS_REFUSAL =
  'Runners run on Linux or macOS: use WSL, a container or a virtual machine.';
export const RUNNER_WARNING =
  'A runner lets coding agents run every command without asking for permission. Run it only in a container or a virtual machine.';
export const HEARTBEAT_PATH = '/api/cli/runner/heartbeat';
export const OUTAGE_WAITS_SECONDS = [5, 10, 20, 40, 60];
const DEFAULT_HEARTBEAT_SECONDS = 30;
const MIN_HEARTBEAT_SECONDS = 5;
const MAX_HEARTBEAT_SECONDS = 300;
const INSTANCE_BYTES = 18;

type Login = { origin: string; entry: ServerEntry } | { code: number };

function byCodeUnit(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

async function loginOf(
  only: string | undefined,
  context: Context,
): Promise<Login> {
  const { servers } = await readCredentials(credentialsPath(context));
  const { err } = context.output;
  if (only !== undefined) {
    const entry = servers[only];
    if (entry !== undefined) return { origin: only, entry };
    err(`Not logged in to ${only}. Run factorydeck login ${only}.`);
    return { code: 1 };
  }
  const origins = Object.keys(servers).sort(byCodeUnit);
  const [origin] = origins;
  const entry = origin === undefined ? undefined : servers[origin];
  if (origin !== undefined && entry !== undefined && origins.length === 1) {
    return { origin, entry };
  }
  if (origins.length === 0) {
    err('Not logged in. Run factorydeck login <url>.');
    return { code: 1 };
  }
  err('Several instances: run factorydeck runner start <url>.');
  for (const name of origins) err(name);
  return { code: 2 };
}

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

function isOutage(status: number): boolean {
  return status === 408 || status === 429 || status >= 500;
}

function failureOf(status: number, body: unknown, origin: string): string {
  if (status === 401) return `Run factorydeck login ${origin}`;
  if (status === 404) {
    return `${origin} does not accept runners. Update the instance.`;
  }
  const error = errorOf(body);
  if ((status === 400 || status === 409) && error !== undefined) return error;
  return `Unexpected answer from ${origin} (HTTP ${status}).`;
}

interface Runner {
  origin: string;
  entry: ServerEntry;
  agents: string[];
  options: RunnerOptions;
  instance: string;
  context: Context;
  stop: AbortSignal;
  connected: boolean;
  outages: number;
}

function connectedLines(runner: Runner): string[] {
  const { agents, options } = runner;
  const agentList = agents.length === 0 ? 'none' : agents.join(', ');
  const labels =
    options.labels.length === 0
      ? ''
      : ` · Labels: ${options.labels.join(', ')}`;
  return [
    `Runner ${runner.entry.machine} connected to ${runner.origin}`,
    `Agents: ${agentList} · Slots: ${options.slots}${labels}`,
    'Waiting for jobs.',
  ];
}

function heartbeat(runner: Runner): Promise<Answer> {
  const { context, options } = runner;
  const http = { fetch: context.fetch, timeoutMs: context.runnerTimeoutMs };
  return request(http, `${runner.origin}${HEARTBEAT_PATH}`, {
    method: 'POST',
    token: runner.entry.token,
    signal: runner.stop,
    body: {
      instance: runner.instance,
      ...(runner.connected ? {} : { start: true }),
      version: CLI_VERSION,
      agents: runner.agents,
      labels: options.labels,
      slots: options.slots,
    },
  });
}

function outageWait(runner: Runner): number {
  if (runner.outages === 0) {
    runner.context.output.err(`Could not reach ${runner.origin}, retrying.`);
  }
  const last = OUTAGE_WAITS_SECONDS.length - 1;
  const wait = OUTAGE_WAITS_SECONDS[Math.min(runner.outages, last)] ?? 60;
  runner.outages += 1;
  return wait;
}

function connectedWait(runner: Runner, body: unknown): number {
  const { out } = runner.context.output;
  if (!runner.connected) {
    for (const line of connectedLines(runner)) out(line);
  } else if (runner.outages > 0) {
    out('Connected again.');
  }
  runner.connected = true;
  runner.outages = 0;
  return heartbeatSeconds(body);
}

function waitAfter(runner: Runner, answer: Answer): number | undefined {
  if (!answer.reached || isOutage(answer.status)) return outageWait(runner);
  if (answer.status === 200) return connectedWait(runner, answer.body);
  runner.context.output.err(
    failureOf(answer.status, answer.body, runner.origin),
  );
  return undefined;
}

async function heartbeats(runner: Runner): Promise<number> {
  const { context, stop } = runner;
  while (!stop.aborted) {
    const answer = await heartbeat(runner);
    if (stop.aborted) break;
    const waitSeconds = waitAfter(runner, answer);
    if (waitSeconds === undefined) return 1;
    await context.sleep(waitSeconds * 1000, stop);
  }
  context.output.out('Runner stopped.');
  return 0;
}

export async function runnerStart(
  only: string | undefined,
  options: RunnerOptions,
  context: Context,
): Promise<number> {
  if (context.platform === 'win32') {
    context.output.err(WINDOWS_REFUSAL);
    return 2;
  }
  const login = await loginOf(only, context);
  if ('code' in login) return login.code;
  const stop = new AbortController();
  context.onStop(() => stop.abort());
  const agents = await findAgents(context.env['PATH'], context.cwd);
  context.output.err(RUNNER_WARNING);
  return heartbeats({
    ...login,
    agents,
    options,
    instance: randomBytes(INSTANCE_BYTES).toString('base64url'),
    context,
    stop: stop.signal,
    connected: false,
    outages: 0,
  });
}
