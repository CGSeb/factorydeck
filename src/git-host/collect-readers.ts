import { repositoryPathOf, hostOf } from '../team/git-host-token.ts';
import type { Database } from '../db/client.ts';
import { openStoredToken } from '../github-app/project-token.ts';
import type { GithubAppTokens } from '../github-app/service.ts';
import type { StoredToken } from '../team/effective-token.ts';
import type {
  GitHostKind,
  RunHostCli,
  SandboxTarget,
} from '../team/host-cli.ts';
import type { SecretKey } from '../team/token-cipher.ts';
import type { Clock } from '../trackers/deadline.ts';
import type { JiraTransport } from '../trackers/jira.ts';
import type { LinearTransport } from '../trackers/linear.ts';
import type { RunCli } from './command.ts';
import type { Readers } from './collect-changes.ts';
import { isJiraProject, jiraIssues } from './collect-jira.ts';
import {
  type TrackerProject,
  effectiveTeamOf,
  linearIssues,
} from './collect-linear.ts';
import { githubCodeReader } from './github-code.ts';
import { githubIssueReader } from './github-issues.ts';
import { gitlabCodeReader } from './gitlab-code.ts';
import { gitlabIssueReader } from './gitlab-issues.ts';
import type { ProjectOutcomeSettings } from './outcome-settings.ts';
import type { CodeReader, IssueReader } from './parse.ts';
import { type RemoteFactory, readRemoteFactory } from './remote-factory.ts';

export interface ReaderContext {
  secretKey: SecretKey;
  readerCli: (target: SandboxTarget) => RunCli;
  linear: LinearTransport;
  jira: JiraTransport;
  jiraClock?: Clock;
}

export interface ReaderTarget {
  gitHost: GitHostKind;
  remote: string;
}

export interface ReadAccess {
  token: string;
  settings: ProjectOutcomeSettings;
  startedAt?: Date;
}

async function issueReaderFor(
  context: ReaderContext,
  { gitHost, remote }: ReaderTarget,
  runCli: RunCli,
  {
    settings,
    startedAt = new Date(),
    linear,
  }: Omit<ReadAccess, 'token'> & { linear?: TrackerProject },
): Promise<IssueReader> {
  if (linear !== undefined && isJiraProject(linear)) {
    return jiraIssues(linear, {
      secretKey: context.secretKey,
      transport: context.jira,
      settings,
      startedAt,
      ...(context.jiraClock === undefined ? {} : { clock: context.jiraClock }),
    });
  }
  if (linear !== undefined) {
    return linearIssues(linear, {
      secretKey: context.secretKey,
      transport: context.linear,
      settings,
    });
  }
  const repository = repositoryPathOf(remote);
  return gitHost === 'github'
    ? githubIssueReader(runCli, repository)
    : gitlabIssueReader(runCli, repository);
}

function codeReaderFor(
  { gitHost, remote }: ReaderTarget,
  runCli: RunCli,
  linear: TrackerProject | undefined,
): CodeReader {
  const repository = repositoryPathOf(remote);
  const team = linear === undefined ? null : effectiveTeamOf(linear);
  return gitHost === 'github'
    ? githubCodeReader(runCli, repository, undefined, team)
    : gitlabCodeReader(runCli, repository, undefined, team);
}

export async function readersFor(
  context: ReaderContext,
  target: ReaderTarget,
  { token, ...access }: ReadAccess,
  linear: TrackerProject | undefined,
): Promise<Readers> {
  const { gitHost, remote } = target;
  const runCli = context.readerCli({ gitHost, host: hostOf(remote), token });
  return {
    issues: await issueReaderFor(context, target, runCli, {
      ...access,
      ...(linear === undefined ? {} : { linear }),
    }),
    code: codeReaderFor(target, runCli, linear),
  };
}

type ReadFactory =
  | { ok: true; token: string; factory: Extract<RemoteFactory, { ok: true }> }
  | { ok: false; reason: string };

export interface FactoryContext {
  db: Database;
  secretKey: SecretKey;
  runHostCli: RunHostCli;
  githubApp?: GithubAppTokens | undefined;
}

export async function remoteFactory(
  { db, secretKey, runHostCli, githubApp }: FactoryContext,
  { remote, gitHost, name }: ReaderTarget & { name: string },
  stored: StoredToken,
): Promise<ReadFactory> {
  const opened = await openStoredToken(
    db,
    { key: secretKey, app: githubApp, name },
    stored,
  );
  if (!opened.ok) return { ok: false, reason: opened.error };
  const { token } = opened;
  const target = {
    gitHost,
    host: hostOf(remote),
    path: repositoryPathOf(remote),
  };
  const factory = await readRemoteFactory(runHostCli, target, token);
  return factory.ok ? { ok: true, token, factory } : factory;
}
