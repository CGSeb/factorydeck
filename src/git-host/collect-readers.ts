import { repositoryPathOf, hostOf } from '../team/git-host-token.ts';
import { type StoredToken, openToken } from '../team/effective-token.ts';
import type {
  GitHostKind,
  RunHostCli,
  SandboxTarget,
} from '../team/host-cli.ts';
import type { SecretKey } from '../team/token-cipher.ts';
import type { LinearTransport } from '../trackers/linear.ts';
import type { RunCli } from './command.ts';
import type { Readers } from './collect-changes.ts';
import {
  type LinearProject,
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
}

export interface ReaderTarget {
  gitHost: GitHostKind;
  remote: string;
}

export interface ReadAccess {
  token: string;
  settings: ProjectOutcomeSettings;
}

async function issueReaderFor(
  context: ReaderContext,
  { gitHost, remote }: ReaderTarget,
  runCli: RunCli,
  {
    settings,
    linear,
  }: { settings: ProjectOutcomeSettings; linear?: LinearProject },
): Promise<IssueReader> {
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
  linear: LinearProject | undefined,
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
  { token, settings }: ReadAccess,
  linear: LinearProject | undefined,
): Promise<Readers> {
  const { gitHost, remote } = target;
  const runCli = context.readerCli({ gitHost, host: hostOf(remote), token });
  return {
    issues: await issueReaderFor(context, target, runCli, {
      settings,
      ...(linear === undefined ? {} : { linear }),
    }),
    code: codeReaderFor(target, runCli, linear),
  };
}

type ReadFactory =
  | { ok: true; token: string; factory: Extract<RemoteFactory, { ok: true }> }
  | { ok: false; reason: string };

export async function remoteFactory(
  { secretKey, runHostCli }: { secretKey: SecretKey; runHostCli: RunHostCli },
  { remote, gitHost }: ReaderTarget,
  stored: StoredToken,
): Promise<ReadFactory> {
  const opened = openToken(secretKey, stored);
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
