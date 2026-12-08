import { eq } from 'drizzle-orm';
import type { Database } from '../db/client.ts';
import { defaultGitHostToken, project } from '../db/schema.ts';
import {
  type StoredToken,
  defaultTokenColumns,
  defaultTokenOfProject,
  effectiveToken,
} from '../team/effective-token.ts';
import { gitHostOf } from '../team/git-host-token.ts';
import {
  type GitHostKind,
  type HostCliOptions,
  type RunHostCli,
  type SandboxTarget,
  hostCliRunner,
} from '../team/host-cli.ts';
import type { SecretKey } from '../team/token-cipher.ts';
import { LinearFailure } from '../trackers/linear-client.ts';
import { type LinearTransport, fetchLinear } from '../trackers/linear.ts';
import {
  CLI_TIMEOUT_MS,
  type RunCli,
  cliRunner,
  firstLine,
} from './command.ts';
import { type Target, targets } from './collect-targets.ts';
import { type AfterSave, afterSave } from './after-save.ts';
import { type IssueCliFactory, issueCli } from './issue-cli.ts';
import type { Changes } from './parse.ts';
import { changesOf } from './collect-changes.ts';
import { readersFor, remoteFactory } from './collect-readers.ts';
import { linearProjectOf } from './collect-linear.ts';
import { flowMappingChanged, readsInFull } from './reads-in-full.ts';
import { projectState, saveRunFinished, saveSuccess } from './store.ts';
import { saveFailure } from './failure-store.ts';
import {
  type CollectionFailure,
  type MissingToken,
  failureMessage,
  missingTokenMessage,
} from './types.ts';

export const UNKNOWN_GIT_HOST = 'Unknown git host';

export interface CollectOptions {
  secretKey: SecretKey;
  hostCli?: HostCliOptions;
  runHostCli?: RunHostCli;
  /** Runs the CLI calls that read one project's issues and requests; spawns the host CLI by default. */
  readerCli?: (target: SandboxTarget) => RunCli;
  issueCli?: IssueCliFactory;
  linear?: LinearTransport;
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
}

interface TokenProject {
  id: number;
  slug: string;
  name: string;
  remote: string;
  gitHost: GitHostKind;
  token: StoredToken;
  tokenRemovals: number;
  trackerChanges: number;
}

interface UnknownHost {
  slug: string;
  name: string;
  remote: string;
  gitHost: null;
  tokenRemovals: number;
}

type Resolved = TokenProject | UnknownHost | { missing: MissingToken };

async function resolve(
  db: Database,
  { id, slug, name }: Target,
): Promise<Resolved | undefined> {
  const [row] = await db
    .select({
      remote: project.remote,
      storedGitHost: project.gitHost,
      ciphertext: project.tokenCiphertext,
      tokenRemovals: project.tokenRemovals,
      trackerChanges: project.trackerChanges,
      ...defaultTokenColumns,
    })
    .from(project)
    .leftJoin(defaultGitHostToken, defaultTokenOfProject)
    .where(eq(project.id, id));
  if (row === undefined) return undefined;
  const { remote, tokenRemovals, trackerChanges } = row;
  const token = effectiveToken({ id, ...row });
  if (token === undefined) return { missing: { project: slug, name } };
  const gitHost = gitHostOf(remote, row.storedGitHost);
  if (gitHost === null) return { slug, name, remote, gitHost, tokenRemovals };
  return {
    id,
    slug,
    name,
    remote,
    gitHost,
    token,
    tokenRemovals,
    trackerChanges,
  };
}

type Outcome =
  (AfterSave & { changes: Changes }) | { failure: CollectionFailure };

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
}

async function collectProject(
  run: Run,
  target: TokenProject,
  startedAt: Date,
): Promise<Outcome> {
  const { db } = run;
  const { gitHost } = target;
  try {
    const read = await remoteFactory(run, target, target.token);
    if (!read.ok) throw new Error(read.reason);
    const repository = target.remote.toLowerCase();
    const state = await projectState(db, target.remote);
    const linear = await linearProjectOf(db, target.id);
    const replace =
      readsInFull(state, gitHost, repository) ||
      (linear !== undefined &&
        flowMappingChanged(state, read.factory.settings.labels));
    const since = replace || state === undefined ? null : state.syncedFrom;
    const readers = await readersFor(
      run,
      target,
      { token: read.token, settings: read.factory.settings },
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
    });
    const after = await afterSave(run, target, linear, {
      token: read.token,
      settings: read.factory.settings,
    });
    return { changes, ...after };
  } catch (error) {
    return failed(db, target, error);
  }
}

async function failed(
  db: Database,
  target: TokenProject,
  error: unknown,
): Promise<Outcome> {
  const { gitHost } = target;
  const reason = reasonOf(error);
  const tracker = error instanceof LinearFailure ? 'linear' : null;
  await saveFailure(db, target.remote, {
    gitHost,
    tracker,
    error: reason,
    tokenRemovals: target.tokenRemovals,
    ...(target.token.source === 'default' && {
      defaultRemovals: {
        host: target.token.host,
        removals: target.token.removals,
      },
    }),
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
  }: CollectOptions,
): Run {
  return { db, secretKey, runHostCli, readerCli, issueCli: cliOf, linear };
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
  };
  const run = runOf(db, options);
  for (const listed of await targets(db)) {
    const target = await resolve(db, listed);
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
    result.flowLabelFailures.push(...outcome.flowLabelFailures);
    result.ticketCloseFailures.push(...outcome.ticketCloseFailures);
    result.projects += 1;
    result.issues += outcome.changes.issues.length;
    result.requests += outcome.changes.requests.length;
  }
  await saveRunFinished(db, now());
  return result;
}

export function collectSummary(result: CollectResult): string[] {
  return [
    `Collected ${String(result.projects)} projects: ${String(result.issues)} issues and ${String(result.requests)} pull or merge requests updated.`,
    ...result.failures.map(failureMessage),
  ];
}

export function missingTokenLines(result: CollectResult): string[] {
  return result.missingTokens.map(missingTokenMessage);
}
