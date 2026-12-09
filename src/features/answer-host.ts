import {
  effectiveTeamOf,
  linearProjectOf,
  openLinearKey,
} from '../git-host/collect-linear.ts';
import { isJiraProject } from '../git-host/collect-jira.ts';
import type { IssueCliFactory } from '../git-host/issue-cli.ts';
import { type IssueHost, issueHost } from '../git-host/issue-host.ts';
import type { Database } from '../db/client.ts';
import type { Transaction } from '../ingest/store.ts';
import type { GitHostKind } from '../team/host-cli.ts';
import type { SecretKey } from '../team/token-cipher.ts';
import { linearIssueHost } from '../trackers/linear-issue-host.ts';
import type { LinearTransport } from '../trackers/linear.ts';
import {
  type AnswerIssue,
  type AnswerProject,
  hostAccess,
} from './answer-target.ts';

export type AnswerTracker = 'linear';

export const JIRA_ANSWERS_UNAVAILABLE =
  'Answers on Jira tickets are not available yet';

export async function onJira(
  db: Database | Transaction,
  found: AnswerProject,
): Promise<boolean> {
  if (!found.tracked) return false;
  return isJiraProject(await linearProjectOf(db, found.id));
}

export interface HostDeps {
  secretKey: SecretKey;
  cliOf: IssueCliFactory;
  linear: LinearTransport;
  timeoutMs: number;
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

async function openLinear(
  deps: HostDeps,
  db: Database | Transaction,
  found: AnswerProject,
  reference: string,
): Promise<Opened | undefined> {
  if (!found.tracked) return undefined;
  const linear = await linearProjectOf(db, found.id);
  if (linear === undefined) return undefined;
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
  const linear = await openLinear(deps, db, found, reference);
  if (linear !== undefined) return linear;
  if (issue.number === null) return NO_ISSUE;
  const access = await hostAccess(db, found, deps.secretKey);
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
