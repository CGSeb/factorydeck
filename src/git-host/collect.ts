import type { Database } from '../db/client.ts';
import {
  type HostCliOptions,
  type RunHostCli,
  type SandboxTarget,
  hostCliRunner,
} from '../team/host-cli.ts';
import type { GithubAppTokens } from '../github-app/service.ts';
import { sharedRemovalsOf } from '../team/effective-token.ts';
import type { SecretKey } from '../team/token-cipher.ts';
import type { Clock } from '../trackers/deadline.ts';
import { type JiraTransport, fetchJira } from '../trackers/jira.ts';
import { JiraReadFailure } from '../trackers/jira-client.ts';
import { LinearFailure } from '../trackers/linear-client.ts';
import { type LinearTransport, fetchLinear } from '../trackers/linear.ts';
import {
  CLI_TIMEOUT_MS,
  type RunCli,
  cliRunner,
  firstLine,
} from './command.ts';
import { targets } from './collect-targets.ts';
import { type AfterSave, afterSave } from './after-save.ts';
import { type IssueCliFactory, issueCli } from './issue-cli.ts';
import type { Changes } from './parse.ts';
import { changesOf } from './collect-changes.ts';
import { readersFor, remoteFactory } from './collect-readers.ts';
import { trackerProjectOf } from './collect-linear.ts';
import { flowMappingChanged, readsInFull } from './reads-in-full.ts';
import { projectState, saveRunFinished, saveSuccess } from './store.ts';
import { saveFailure } from './failure-store.ts';
import type { SkippedTickets } from './collect-summary.ts';
import type { CollectionFailure, MissingToken } from './types.ts';
import type { FactoryTracker } from '../trackers/factory-tracker.ts';
import {
  type TokenProject,
  type UnknownHost,
  resolve,
} from './collect-resolve.ts';

export const UNKNOWN_GIT_HOST = 'Unknown git host';

export interface CollectOptions {
  secretKey: SecretKey;
  hostCli?: HostCliOptions;
  runHostCli?: RunHostCli;
  /** Runs the CLI calls that read one project's issues and requests; spawns the host CLI by default. */
  readerCli?: (target: SandboxTarget) => RunCli;
  issueCli?: IssueCliFactory;
  linear?: LinearTransport;
  jira?: JiraTransport;
  jiraClock?: Clock;
  githubApp?: GithubAppTokens;
  timeoutMs?: number;
  now?: () => Date;
}

export interface CollectResult {
  projects: number;
  issues: number;
  requests: number;
  failures: CollectionFailure[];
  missingTokens: MissingToken[];
  flowLabelFailures: string[];
  ticketCloseFailures: string[];
  skipped: SkippedTickets[];
}

type Outcome =
  | (AfterSave & { changes: Changes; skipped: string[] })
  | { failure: CollectionFailure };

function reasonOf(error: unknown): string {
  return (
    firstLine(error instanceof Error ? error.message : String(error)) ||
    'unknown error'
  );
}

interface Run {
  db: Database;
  secretKey: SecretKey;
  runHostCli: RunHostCli;
  readerCli: (target: SandboxTarget) => RunCli;
  issueCli: IssueCliFactory;
  linear: LinearTransport;
  jira: JiraTransport;
  jiraClock?: Clock;
  githubApp?: GithubAppTokens | undefined;
  now: () => Date;
}

async function collectProject(
  run: Run,
  target: TokenProject,
  startedAt: Date,
): Promise<Outcome> {
  const { db } = run;
  const { gitHost } = target;
  let factoryTracker: FactoryTracker | undefined;
  try {
    const read = await remoteFactory(run, target, target.token);
    if (!read.ok) throw new Error(read.reason);
    factoryTracker = read.factory.settings.tracker;
    const repository = target.remote.toLowerCase();
    const state = await projectState(db, target.remote);
    const linear = await trackerProjectOf(db, target.id);
    const replace =
      readsInFull(state, gitHost, repository) ||
      (linear !== undefined &&
        flowMappingChanged(state, read.factory.settings.labels));
    const since = replace || state === undefined ? null : state.syncedFrom;
    const readers = await readersFor(
      run,
      target,
      { token: read.token, settings: read.factory.settings, startedAt },
      linear,
    );
    const changes = await changesOf(db, target.remote, readers, since);
    const milestones = await readers.issues.milestones();
    const blockers = await readers.issues.blockers({
      since,
      closedUpdated: changes.issues.some((issue) => issue.state === 'closed'),
    });
    await saveSuccess(db, target.remote, {
      gitHost,
      repository,
      startedAt,
      replace,
      changes,
      milestones,
      blockers,
      settings: read.factory.settings,
      trackerChanges: target.trackerChanges,
      now: run.now(),
    });
    const after = await afterSave(run, target, linear, {
      token: read.token,
      settings: read.factory.settings,
    });
    return { changes, skipped: readers.issues.skipped?.() ?? [], ...after };
  } catch (error) {
    return failed(db, target, error, factoryTracker);
  }
}

async function failed(
  db: Database,
  target: TokenProject,
  error: unknown,
  factoryTracker?: FactoryTracker,
): Promise<Outcome> {
  const { gitHost } = target;
  const reason = reasonOf(error);
  const tracker =
    error instanceof LinearFailure
      ? 'linear'
      : error instanceof JiraReadFailure
        ? 'jira'
        : null;
  await saveFailure(db, target.remote, {
    gitHost,
    tracker,
    error: reason,
    tokenRemovals: target.tokenRemovals,
    ...(factoryTracker !== undefined && { factoryTracker }),
    ...sharedRemovalsOf(target.token),
  });
  return {
    failure: {
      project: target.slug,
      name: target.name,
      gitHost,
      tracker,
      reason,
    },
  };
}

async function unknownHost(
  db: Database,
  { slug, name, remote, tokenRemovals }: UnknownHost,
): Promise<Outcome> {
  await saveFailure(db, remote, {
    gitHost: null,
    error: UNKNOWN_GIT_HOST,
    tokenRemovals,
  });
  return {
    failure: {
      project: slug,
      name,
      gitHost: null,
      tracker: null,
      reason: UNKNOWN_GIT_HOST,
    },
  };
}

function runOf(
  db: Database,
  {
    secretKey,
    hostCli = {},
    runHostCli = hostCliRunner(hostCli),
    timeoutMs = CLI_TIMEOUT_MS,
    readerCli = (target) => cliRunner(target, { ...hostCli, timeoutMs }),
    issueCli: cliOf = (target) => issueCli(target, { ...hostCli, timeoutMs }),
    linear = fetchLinear(),
    jira = fetchJira(),
    jiraClock,
    githubApp,
    now = () => new Date(),
  }: CollectOptions,
): Run {
  return {
    ...(jiraClock === undefined ? {} : { jiraClock }),
    githubApp,
    now,
    db,
    secretKey,
    runHostCli,
    readerCli,
    issueCli: cliOf,
    linear,
    jira,
  };
}

function counted(
  result: CollectResult,
  { slug, name }: { slug: string; name: string },
  outcome: Exclude<Outcome, { failure: CollectionFailure }>,
): void {
  result.flowLabelFailures.push(...outcome.flowLabelFailures);
  result.ticketCloseFailures.push(...outcome.ticketCloseFailures);
  if (outcome.skipped.length > 0) {
    result.skipped.push({ project: slug, name, keys: outcome.skipped });
  }
  result.projects += 1;
  result.issues += outcome.changes.issues.length;
  result.requests += outcome.changes.requests.length;
}

export async function collect(
  db: Database,
  options: CollectOptions,
): Promise<CollectResult> {
  const { now = () => new Date() } = options;
  const result: CollectResult = {
    projects: 0,
    issues: 0,
    requests: 0,
    failures: [],
    missingTokens: [],
    flowLabelFailures: [],
    ticketCloseFailures: [],
    skipped: [],
  };
  const run = runOf(db, options);
  for (const listed of await targets(db)) {
    const target = await resolve(db, listed, options.githubApp);
    if (target === undefined) continue;
    if ('missing' in target) {
      result.missingTokens.push(target.missing);
      continue;
    }
    const outcome =
      target.gitHost === null
        ? await unknownHost(db, target)
        : await collectProject(run, target, now());
    if ('failure' in outcome) {
      result.failures.push(outcome.failure);
      continue;
    }
    counted(result, target, outcome);
  }
  await saveRunFinished(db, now());
  return result;
}

export { collectSummary, missingTokenLines } from './collect-summary.ts';
