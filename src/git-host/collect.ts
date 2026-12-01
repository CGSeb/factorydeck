import { asc } from 'drizzle-orm';
import type { Database } from '../db/client.ts';
import { project } from '../db/schema.ts';
import { projectNames } from '../projects/names.ts';
import {
  NO_SECRET_KEY,
  gitHostOf,
  hostOf,
  repositoryPathOf,
} from '../team/git-host-token.ts';
import {
  type GitHostKind,
  type HostCliOptions,
  type RunHostCli,
  type SandboxTarget,
  hostCliRunner,
} from '../team/host-cli.ts';
import { type SecretKey, decryptToken } from '../team/token-cipher.ts';
import {
  CLI_TIMEOUT_MS,
  type RunCli,
  cliRunner,
  firstLine,
} from './command.ts';
import { githubReader } from './github.ts';
import { gitlabReader } from './gitlab.ts';
import type { Changes, GitHostReader } from './parse.ts';
import { type RemoteFactory, readRemoteFactory } from './remote-factory.ts';
import {
  type ProjectState,
  pendingRequests,
  projectState,
  saveFailure,
  saveRunFinished,
  saveSuccess,
} from './store.ts';
import {
  type CollectionFailure,
  type MissingToken,
  failureMessage,
  missingTokenMessage,
} from './types.ts';

export const TOKEN_UNREADABLE = 'Token cannot be decrypted: set it again';
export const UNKNOWN_GIT_HOST = 'Unknown git host';

export interface CollectOptions {
  secretKey: SecretKey;
  hostCli?: HostCliOptions;
  runHostCli?: RunHostCli;
  /** Runs the CLI calls that read one project's issues and requests; spawns the host CLI by default. */
  readerCli?: (target: SandboxTarget) => RunCli;
  timeoutMs?: number;
  now?: () => Date;
}

export interface CollectResult {
  projects: number;
  issues: number;
  requests: number;
  failures: CollectionFailure[];
  missingTokens: MissingToken[];
}

interface TokenProject {
  id: number;
  slug: string;
  name: string;
  remote: string;
  gitHost: GitHostKind;
  ciphertext: string;
  tokenRemovals: number;
}

interface UnknownHost {
  slug: string;
  name: string;
  remote: string;
  gitHost: null;
  tokenRemovals: number;
}

interface Targets {
  collected: (TokenProject | UnknownHost)[];
  missingTokens: MissingToken[];
}

async function targets(db: Database): Promise<Targets> {
  const [rows, names] = await Promise.all([
    db
      .select({
        id: project.id,
        slug: project.slug,
        remote: project.remote,
        storedGitHost: project.gitHost,
        ciphertext: project.tokenCiphertext,
        tokenRemovals: project.tokenRemovals,
      })
      .from(project)
      .orderBy(asc(project.slug)),
    projectNames(db),
  ]);
  const order = new Map(
    names.options().map((option, index) => [option.project, index]),
  );
  const rank = (slug: string): number => order.get(slug) ?? order.size;
  rows.sort((a, b) => rank(a.slug) - rank(b.slug));
  const result: Targets = { collected: [], missingTokens: [] };
  for (const row of rows) {
    const { id, slug, remote, storedGitHost, ciphertext, tokenRemovals } = row;
    const name = names.label(slug);
    const gitHost = gitHostOf(remote, storedGitHost);
    if (ciphertext === null) {
      result.missingTokens.push({ project: slug, name });
      continue;
    }
    if (gitHost === null) {
      result.collected.push({ slug, name, remote, gitHost, tokenRemovals });
      continue;
    }
    result.collected.push({
      id,
      slug,
      name,
      remote,
      gitHost,
      ciphertext,
      tokenRemovals,
    });
  }
  return result;
}

async function changesOf(
  db: Database,
  remote: string,
  reader: GitHostReader,
  since: Date | null,
): Promise<Changes> {
  const changes = await reader.changes(since);
  if (since === null) return changes;
  const updated = new Set(changes.requests.map((request) => request.number));
  const pending = (await pendingRequests(db, remote)).filter(
    (number) => !updated.has(number),
  );
  return {
    issues: changes.issues,
    requests: [...changes.requests, ...(await reader.requests(pending))],
  };
}

type Outcome = { changes: Changes } | { failure: CollectionFailure };

function reasonOf(error: unknown): string {
  return (
    firstLine(error instanceof Error ? error.message : String(error)) ||
    'unknown error'
  );
}

function readsInFull(
  state: ProjectState | undefined,
  gitHost: GitHostKind,
  repository: string,
): boolean {
  return (
    state?.gitHost !== gitHost ||
    state.repository !== repository ||
    !state.outcomeSettings ||
    !state.historyRead ||
    !state.fixRead ||
    !state.stateEventsRead ||
    !state.bodyClosesRead ||
    !state.milestonesRead ||
    !state.assigneesRead
  );
}

interface Run {
  db: Database;
  secretKey: SecretKey;
  runHostCli: RunHostCli;
  readerCli: (target: SandboxTarget) => RunCli;
}

type ReadFactory =
  | { ok: true; token: string; factory: Extract<RemoteFactory, { ok: true }> }
  | { ok: false; reason: string };

async function remoteFactory(
  run: Run,
  { id, remote, gitHost, ciphertext }: TokenProject,
): Promise<ReadFactory> {
  if (run.secretKey.status !== 'ok')
    return { ok: false, reason: NO_SECRET_KEY };
  const token = decryptToken(run.secretKey.key, id, ciphertext);
  if (token === undefined) return { ok: false, reason: TOKEN_UNREADABLE };
  const target = {
    gitHost,
    host: hostOf(remote),
    path: repositoryPathOf(remote),
  };
  const factory = await readRemoteFactory(run.runHostCli, target, token);
  return factory.ok ? { ok: true, token, factory } : factory;
}

function readerFor(
  run: Run,
  { gitHost, remote }: TokenProject,
  token: string,
): GitHostReader {
  const runCli = run.readerCli({ gitHost, host: hostOf(remote), token });
  const repository = repositoryPathOf(remote);
  return gitHost === 'github'
    ? githubReader(runCli, repository)
    : gitlabReader(runCli, repository);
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
    const reader = readerFor(run, target, read.token);
    const changes = await changesOf(db, target.remote, reader, since);
    const milestones = await reader.milestones();
    await saveSuccess(db, target.remote, {
      gitHost,
      repository,
      startedAt,
      replace,
      changes,
      milestones,
      settings: read.factory.settings,
    });
    return { changes };
  } catch (error) {
    const reason = reasonOf(error);
    await saveFailure(db, target.remote, {
      gitHost,
      error: reason,
      tokenRemovals: target.tokenRemovals,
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
    now = () => new Date(),
  }: CollectOptions,
): Promise<CollectResult> {
  const { collected, missingTokens } = await targets(db);
  const result: CollectResult = {
    projects: 0,
    issues: 0,
    requests: 0,
    failures: [],
    missingTokens,
  };
  const run: Run = { db, secretKey, runHostCli, readerCli };
  for (const target of collected) {
    const outcome =
      target.gitHost === null
        ? await unknownHost(db, target)
        : await collectProject(run, target, now());
    if ('failure' in outcome) {
      result.failures.push(outcome.failure);
      continue;
    }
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
