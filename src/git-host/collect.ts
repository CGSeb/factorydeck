import { eq } from 'drizzle-orm';
import type { Database } from '../db/client.ts';
import { defaultGitHostToken, project } from '../db/schema.ts';
import {
  type StoredToken,
  defaultTokenColumns,
  defaultTokenOfProject,
  effectiveToken,
  openToken,
} from '../team/effective-token.ts';
import { gitHostOf, hostOf, repositoryPathOf } from '../team/git-host-token.ts';
import {
  type GitHostKind,
  type HostCliOptions,
  type RunHostCli,
  type SandboxTarget,
  hostCliRunner,
} from '../team/host-cli.ts';
import type { SecretKey } from '../team/token-cipher.ts';
import {
  CLI_TIMEOUT_MS,
  type RunCli,
  cliRunner,
  firstLine,
} from './command.ts';
import { type Target, targets } from './collect-targets.ts';
import { cleanAfterCollection } from './flow-label-cleanup.ts';
import { githubCodeReader } from './github-code.ts';
import { githubIssueReader } from './github-issues.ts';
import { gitlabCodeReader } from './gitlab-code.ts';
import { gitlabIssueReader } from './gitlab-issues.ts';
import { type IssueCliFactory, issueCli } from './issue-cli.ts';
import type { Changes, CodeReader, IssueReader } from './parse.ts';
import { type Readers, changesOf } from './collect-changes.ts';
import { type RemoteFactory, readRemoteFactory } from './remote-factory.ts';
import { readsInFull } from './reads-in-full.ts';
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
}

interface TokenProject {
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
  return { slug, name, remote, gitHost, token, tokenRemovals, trackerChanges };
}

type Outcome =
  | { changes: Changes; flowLabelFailures: string[] }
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
}

type ReadFactory =
  | { ok: true; token: string; factory: Extract<RemoteFactory, { ok: true }> }
  | { ok: false; reason: string };

async function remoteFactory(
  run: Run,
  { remote, gitHost, token: stored }: TokenProject,
): Promise<ReadFactory> {
  const opened = openToken(run.secretKey, stored);
  if (!opened.ok) return { ok: false, reason: opened.error };
  const { token } = opened;
  const target = {
    gitHost,
    host: hostOf(remote),
    path: repositoryPathOf(remote),
  };
  const factory = await readRemoteFactory(run.runHostCli, target, token);
  return factory.ok ? { ok: true, token, factory } : factory;
}

function issueReaderFor(
  { gitHost, remote }: TokenProject,
  runCli: RunCli,
): IssueReader {
  const repository = repositoryPathOf(remote);
  return gitHost === 'github'
    ? githubIssueReader(runCli, repository)
    : gitlabIssueReader(runCli, repository);
}

function codeReaderFor(
  { gitHost, remote }: TokenProject,
  runCli: RunCli,
): CodeReader {
  const repository = repositoryPathOf(remote);
  return gitHost === 'github'
    ? githubCodeReader(runCli, repository)
    : gitlabCodeReader(runCli, repository);
}

function readersFor(run: Run, target: TokenProject, token: string): Readers {
  const { gitHost, remote } = target;
  const runCli = run.readerCli({ gitHost, host: hostOf(remote), token });
  return {
    issues: issueReaderFor(target, runCli),
    code: codeReaderFor(target, runCli),
  };
}

async function collectProject(
  run: Run,
  target: TokenProject,
  startedAt: Date,
): Promise<Outcome> {
  const { db } = run;
  const { gitHost } = target;
  try {
    const read = await remoteFactory(run, target);
    if (!read.ok) throw new Error(read.reason);
    const repository = target.remote.toLowerCase();
    const state = await projectState(db, target.remote);
    const replace = readsInFull(state, gitHost, repository);
    const since = replace || state === undefined ? null : state.syncedFrom;
    const readers = readersFor(run, target, read.token);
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
    const flowLabelFailures = await cleanAfterCollection(
      db,
      run.issueCli,
      target,
      { token: read.token, settings: read.factory.settings },
    );
    return { changes, flowLabelFailures };
  } catch (error) {
    const reason = reasonOf(error);
    await saveFailure(db, target.remote, {
      gitHost,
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
      failure: { project: target.slug, name: target.name, gitHost, reason },
    };
  }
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
    failure: { project: slug, name, gitHost: null, reason: UNKNOWN_GIT_HOST },
  };
}

export async function collect(
  db: Database,
  {
    secretKey,
    hostCli = {},
    runHostCli = hostCliRunner(hostCli),
    timeoutMs = CLI_TIMEOUT_MS,
    readerCli = (target) => cliRunner(target, { ...hostCli, timeoutMs }),
    issueCli: cliOf = (target) => issueCli(target, { ...hostCli, timeoutMs }),
    now = () => new Date(),
  }: CollectOptions,
): Promise<CollectResult> {
  const result: CollectResult = {
    projects: 0,
    issues: 0,
    requests: 0,
    failures: [],
    missingTokens: [],
    flowLabelFailures: [],
  };
  const run: Run = { db, secretKey, runHostCli, readerCli, issueCli: cliOf };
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
