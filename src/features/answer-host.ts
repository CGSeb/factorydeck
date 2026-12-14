import {
  effectiveTeamOf,
  trackerProjectOf,
  openLinearKey,
} from '../git-host/collect-linear.ts';
import {
  isJiraProject,
  openJiraCredentials,
} from '../git-host/collect-jira.ts';
import type { TrackerProject } from '../git-host/collect-linear.ts';
import type { GithubAppTokens } from '../github-app/service.ts';
import type { IssueCliFactory } from '../git-host/issue-cli.ts';
import { type IssueHost, issueHost } from '../git-host/issue-host.ts';
import type { Database } from '../db/client.ts';
import type { Transaction } from '../db/transaction.ts';
import type { GitHostKind } from '../team/host-cli.ts';
import type { SecretKey } from '../team/token-cipher.ts';
import type { JiraTransport } from '../trackers/jira.ts';
import { jiraIssueHost } from '../trackers/jira-issue-host.ts';
import { linearIssueHost } from '../trackers/linear-issue-host.ts';
import type { LinearTransport } from '../trackers/linear.ts';
import {
  type AnswerIssue,
  type AnswerProject,
  hostAccess,
} from './answer-target.ts';

export type AnswerTracker = 'linear' | 'jira';

export interface HostDeps {
  secretKey: SecretKey;
  cliOf: IssueCliFactory;
  linear: LinearTransport;
  jira: JiraTransport;
  timeoutMs: number;
  githubApp?: GithubAppTokens | undefined;
}

type Opened =
  | {
      ok: true;
      host: IssueHost;
      gitHost: GitHostKind | null;
      tracker: AnswerTracker | null;
    }
  | { ok: false; missing: boolean; error: string };

const NO_ISSUE: Opened = { ok: false, missing: true, error: '' };

function openJira(
  deps: HostDeps,
  found: AnswerProject,
  jira: TrackerProject,
  reference: string,
): Opened {
  const opened = openJiraCredentials(deps.secretKey, jira);
  if (!opened.ok) return { ok: false, missing: false, error: opened.error };
  return {
    ok: true,
    gitHost: found.gitHost,
    tracker: 'jira',
    host: jiraIssueHost({
      transport: deps.jira,
      credentials: opened.credentials,
      reference,
    }),
  };
}

async function openTracker(
  deps: HostDeps,
  db: Database | Transaction,
  found: AnswerProject,
  reference: string,
): Promise<Opened | undefined> {
  if (!found.tracked) return undefined;
  const linear = await trackerProjectOf(db, found.id);
  if (linear === undefined) return undefined;
  if (isJiraProject(linear)) return openJira(deps, found, linear, reference);
  const opened = openLinearKey(deps.secretKey, linear);
  if (!opened.ok) return { ok: false, missing: false, error: opened.error };
  return {
    ok: true,
    gitHost: found.gitHost,
    tracker: 'linear',
    host: linearIssueHost({
      transport: deps.linear,
      key: opened.key,
      team: effectiveTeamOf(linear),
      reference,
    }),
  };
}

export async function openHost(
  deps: HostDeps,
  db: Database | Transaction,
  found: AnswerProject,
  { reference, issue }: { reference: string; issue: AnswerIssue },
): Promise<Opened> {
  const tracker = await openTracker(deps, db, found, reference);
  if (tracker !== undefined) return tracker;
  if (issue.number === null) return NO_ISSUE;
  const access = await hostAccess(db, found, deps.secretKey, deps.githubApp);
  if (!access.ok) return { ok: false, missing: false, error: access.error };
  const { target, token } = access;
  const cli = deps.cliOf({ gitHost: target.gitHost, host: target.host, token });
  return {
    ok: true,
    gitHost: target.gitHost,
    tracker: null,
    host: issueHost(
      cli,
      { ...target, issue: issue.number, issueUrl: issue.url },
      deps.timeoutMs,
    ),
  };
}

export function reachable(
  found: AnswerProject,
  issue: AnswerIssue | undefined,
): issue is AnswerIssue {
  return issue !== undefined && (found.tracked || issue.number !== null);
}

export function moveWarning(
  tracker: AnswerTracker | null,
  error: string,
): string {
  return tracker === null
    ? `Your answer is posted, but the labels could not be changed: ${error}`
    : `Your answer is posted, but the ticket's status could not be changed: ${error}`;
}
