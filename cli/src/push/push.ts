import { compareText } from '../../../src/text/compare.ts';
import type { Context, Output } from '../context.ts';
import { type ServerEntry, readCredentials } from '../credentials.ts';
import { credentialsPath, homeFile } from '../home.ts';
import { dashboardsPath, readDashboards } from '../dashboards.ts';
import { runnerTokenRefused, runnerTokenSetup } from '../runner-token.ts';
import { releaseLock, takeLock } from './lock.ts';
import { type PushSession, findSessions } from './logs.ts';
import { type Destinations, resolveDestinations } from './projects.ts';
import {
  type PushFailure,
  type ServerLog,
  type ServerResult,
  pushServer,
} from './server-push.ts';
import { logOutput, messageOf, pushLogPath, trimLog } from './push-log.ts';
import {
  type PushState,
  readState,
  saveKeepingPending,
  serverLogs,
  writeState,
} from './state.ts';

export const BACKGROUND_FLAG = '--background';

const EXIT_OK = 0;
const EXIT_FAILURE = 1;

function byOrigin(
  sessions: readonly PushSession[],
  destinations: Destinations,
  only: string | undefined,
): Map<string, ServerLog[]> {
  const servers = new Map<string, ServerLog[]>();
  for (const session of sessions) {
    const entry = destinations.bySession.get(session.key);
    if (entry === undefined) continue;
    const origin = entry.dashboardOrigin;
    if (only !== undefined && origin !== only) continue;
    const remote = entry.remote === null ? null : `https://${entry.remote}`;
    const logs = servers.get(origin) ?? [];
    logs.push(...session.logs.map((log) => ({ log, remote })));
    servers.set(origin, logs);
  }
  return servers;
}

interface PushLogin {
  token: string;
  runner?: string | undefined;
}

export function failureLine(
  origin: string,
  failure: PushFailure,
  viaRunnerToken = false,
): string {
  switch (failure.kind) {
    case 'unreachable':
      return `Could not reach ${origin}, will send next time.`;
    case 'token':
      return viaRunnerToken
        ? runnerTokenRefused(origin)
        : `Token refused by ${origin}: run factorydeck login ${origin}.`;
    case 'mismatch':
      return `Offset mismatch on ${origin}, will send next time.`;
    case 'paused':
      return `${origin} runs an older FactoryDeck: sending with this CLI is paused until it is updated.`;
    case 'too-old':
      return `${origin} has data from a newer parser. Update the CLI: npm i -g factorydeck`;
    case 'refused':
      return `${origin} refused the data: ${failure.error} (${failure.status}).`;
  }
}

function resentPart(resent: number): string {
  if (resent === 0) return '';
  return `, ${resent} ${resent === 1 ? 'log' : 'logs'} resent`;
}

function skippedPart(skipped: number): string {
  if (skipped === 0) return '';
  return ` (${skipped} ${skipped === 1 ? 'line' : 'lines'} over 20 MB skipped)`;
}

function report(
  login: { origin: string; runner?: string | undefined },
  result: ServerResult,
  output: Output,
): void {
  const { origin } = login;
  if (result.batches > 0) {
    output.out(
      `${origin}: ${result.sessions.size} sessions, ${result.apiCalls} API calls, ${result.frictions} frictions sent${resentPart(result.resent.size)}.${skippedPart(result.skippedLines.size)}`,
    );
  } else if (result.failure === undefined) {
    output.out(`${origin}: nothing new.`);
  }
  if (result.failure !== undefined) {
    output.err(failureLine(origin, result.failure, login.runner !== undefined));
  }
}

interface Run {
  context: Context;
  state: PushState;
  statePath: string;
}

async function pushAll(
  run: Run,
  servers: Map<string, ServerLog[]>,
  tokens: Record<string, PushLogin>,
): Promise<number> {
  const { context, state } = run;
  const origins = [...servers.keys()].sort(compareText);
  let code = EXIT_OK;
  for (const origin of origins.filter((item) => tokens[item] === undefined)) {
    context.output.err(
      `Not logged in to ${origin}: run factorydeck login ${origin}.`,
    );
    code = EXIT_FAILURE;
  }
  for (const origin of origins) {
    const login = tokens[origin];
    if (login === undefined) continue;
    const result = await pushServer(
      { origin, token: login.token, runner: login.runner, context },
      servers.get(origin) ?? [],
      serverLogs(state, origin),
      () => saveKeepingPending(run.statePath, state),
    );
    report({ origin, runner: login.runner }, result, context.output);
    if (result.failure !== undefined) code = EXIT_FAILURE;
  }
  return code;
}

function withRunnerToken(
  servers: Record<string, ServerEntry>,
  context: Context,
): Record<string, PushLogin> {
  const setup = runnerTokenSetup(context.env, context.hostname);
  if (setup.kind === 'refused') context.output.err(setup.message);
  if (setup.kind !== 'token' || servers[setup.origin] !== undefined) {
    return servers;
  }
  return {
    ...servers,
    [setup.origin]: { token: setup.token, runner: setup.name },
  };
}

async function pushFrom(run: Run, only: string | undefined): Promise<number> {
  const { context, state } = run;
  const credentials = await readCredentials(credentialsPath(context));
  const settings = await readDashboards(dashboardsPath(context));
  const tokens = withRunnerToken(credentials.servers, context);
  const sessions = await findSessions(context);
  const destinations = await resolveDestinations(sessions, state, context, {
    loggedIn: Object.keys(tokens),
    settings,
  });
  for (const root of destinations.invalidRoots) {
    context.output.err(`Invalid dashboard.url in ${root}`);
  }
  for (const { root, from, to } of destinations.changedRoots) {
    const commands =
      to === null
        ? 'factorydeck dashboard unset'
        : 'factorydeck dashboard set <url> or factorydeck dashboard unset';
    context.output.err(
      `${root}: its origin remote changed from ${from} to ${to ?? 'none'}, so nothing is sent. Run ${commands} in it.`,
    );
  }
  const changed = destinations.changedRoots.length > 0;
  const servers = byOrigin(sessions, destinations, only);
  if (servers.size === 0) {
    if (changed) return EXIT_FAILURE;
    context.output.out(
      only === undefined
        ? 'No factory project has a dashboard.url.'
        : `No factory project has a dashboard.url on ${only}.`,
    );
    return EXIT_OK;
  }
  const code = await pushAll(run, servers, tokens);
  return changed ? EXIT_FAILURE : code;
}

export async function pushLocked(
  only: string | undefined,
  context: Context,
): Promise<number> {
  const startedAt = new Date(context.now()).toISOString();
  const statePath = homeFile(context, 'state.json');
  const state = await readState(statePath);
  state.lastPush = { startedAt, finishedAt: null, exitCode: null };
  state.pendingSince = null;
  await writeState(statePath, state);
  let code = EXIT_FAILURE;
  try {
    code = await pushFrom({ context, state, statePath }, only);
    return code;
  } finally {
    const finishedAt = new Date(context.now()).toISOString();
    state.lastPush = { startedAt, finishedAt, exitCode: code };
    await saveKeepingPending(statePath, state);
  }
}

export function backgroundArguments(only: string | undefined): string[] {
  return [
    'push',
    BACKGROUND_FLAG,
    ...(only === undefined ? [] : ['--server', only]),
  ];
}

interface ErrorLog {
  output: Output;
  recording: <T>(action: () => Promise<T>) => Promise<T>;
}

function errorLog(context: Context, file: string): ErrorLog {
  const log = logOutput(context, file);
  const { out, err, terminal } = context.output;
  return {
    output: {
      out,
      err: (line) => {
        err(line);
        log.output.err(line);
      },
      terminal,
    },
    recording: async (action) => {
      try {
        return await action();
      } catch (error) {
        log.output.err(messageOf(error));
        throw error;
      } finally {
        await log.flushed();
      }
    },
  };
}

export async function push(
  only: string | undefined,
  context: Context,
): Promise<number> {
  const lock = homeFile(context, 'push.lock');
  const file = pushLogPath(context);
  const log = errorLog(context, file);
  if (!(await log.recording(() => takeLock(lock)))) {
    context.output.out('Another push is running.');
    return EXIT_OK;
  }
  try {
    return await log.recording(() =>
      pushLocked(only, { ...context, output: log.output }),
    );
  } finally {
    await trimLog(file);
    await log
      .recording(() => releaseLock(lock))
      .catch(async (error: unknown) => {
        await trimLog(file);
        throw error;
      });
    const { pendingSince } = await readState(homeFile(context, 'state.json'));
    if (pendingSince !== null) {
      await context
        .startBackground(backgroundArguments(undefined))
        .catch(() => undefined);
    }
  }
}
