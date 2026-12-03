import { CLI_OF } from '../team/host-cli.ts';
import {
  REPOSITORY_NOT_FOUND,
  endpoints,
  unreachableHost,
} from '../team/token-check.ts';
import { githubChecks, gitlabChecks } from './checks.ts';
import {
  type IssueCli,
  type IssueCliResult,
  hostMessage,
} from './issue-cli.ts';
import {
  type HostOutcome,
  type IssueTarget,
  postComment,
} from './issue-host.ts';
import { type Json, field, isJson, positive, text } from './parse.ts';
import type { ChecksSummary } from './types.ts';

export type MergeMethod = 'squash' | 'merge' | 'rebase';

export const MERGE_METHODS: readonly MergeMethod[] = [
  'squash',
  'merge',
  'rebase',
];

export interface LivePullRequest {
  number: number;
  url: string;
  title: string;
  state: 'open' | 'draft';
  draft: boolean;
  mergeable: boolean | null;
  checks: ChecksSummary;
  headSha: string;
  branch: string;
  fork: boolean;
}

export type MergeOutcome =
  | { ok: true }
  | { ok: false; changed: true }
  | { ok: false; changed: false; error: string };

export type PullRequestTarget = Omit<IssueTarget, 'issue' | 'issueUrl'>;

export interface PullRequestHost {
  read: (number: number) => Promise<HostOutcome<LivePullRequest | null>>;
  merge: (
    pullRequest: LivePullRequest,
    method: MergeMethod,
  ) => Promise<MergeOutcome>;
  comment: (
    pullRequest: { number: number; url: string },
    body: string,
  ) => Promise<HostOutcome<string>>;
}

type Failed = Extract<IssueCliResult, { ok: false }>;

export const GITHUB_PULL_REQUEST_FIELDS =
  'number,title,url,state,isDraft,mergeable,headRefOid,headRefName,isCrossRepository,statusCheckRollup';

const GITLAB_NOT_COMPUTED = new Set([
  'checking',
  'unchecked',
  'preparing',
  'approvals_syncing',
]);

function failed(
  target: PullRequestTarget,
  result: Failed,
  timeoutMs: number,
): string {
  if (result.timedOut === true) {
    return `${CLI_OF[target.gitHost]} did not answer within ${String(Math.round(timeoutMs / 1000))} seconds`;
  }
  if (
    result.failure !== 'missing' &&
    result.status !== 401 &&
    result.message !== ''
  ) {
    return result.message;
  }
  return hostMessage(target, result, false);
}

function unexpected(target: PullRequestTarget): { ok: false; error: string } {
  return { ok: false, error: unreachableHost(target.host) };
}

function live(
  row: Json,
  values: Omit<LivePullRequest, 'number' | 'url' | 'title' | 'state'>,
): LivePullRequest | undefined {
  const number = positive(row['number'] ?? row['iid']);
  if (number === undefined || values.headSha === '') return undefined;
  return {
    number,
    url: text(row['url'] ?? row['web_url']),
    title: text(row['title']),
    state: values.draft ? 'draft' : 'open',
    ...values,
  };
}

export function githubPullRequest(
  row: unknown,
): LivePullRequest | null | undefined {
  if (!isJson(row)) return undefined;
  if (text(row['state']).toUpperCase() !== 'OPEN') return null;
  const mergeable = text(row['mergeable']).toUpperCase();
  return live(row, {
    draft: row['isDraft'] === true,
    mergeable:
      mergeable === 'CONFLICTING'
        ? false
        : mergeable === 'UNKNOWN'
          ? null
          : true,
    checks: githubChecks(row['statusCheckRollup']),
    headSha: text(row['headRefOid']),
    branch: text(row['headRefName']),
    fork: row['isCrossRepository'] === true,
  });
}

function gitlabMergeable(row: Json): boolean | null {
  const status = text(row['detailed_merge_status']).toLowerCase();
  if (row['has_conflicts'] === true || status === 'conflict') return false;
  return GITLAB_NOT_COMPUTED.has(status) ? null : true;
}

export function gitlabPullRequest(
  row: unknown,
): LivePullRequest | null | undefined {
  if (!isJson(row)) return undefined;
  if (text(row['state']).toLowerCase() !== 'opened') return null;
  const source = row['source_project_id'];
  const targetProject = row['target_project_id'];
  return live(row, {
    draft: row['draft'] === true || row['work_in_progress'] === true,
    mergeable: gitlabMergeable(row),
    checks: gitlabChecks(field(row['head_pipeline'], 'status')),
    headSha: text(row['sha']),
    branch: text(row['source_branch']),
    fork:
      source !== undefined &&
      targetProject !== undefined &&
      source !== targetProject,
  });
}

function branchPath(branch: string): string {
  return branch.split('/').map(encodeURIComponent).join('/');
}

function mergeArgs(
  target: PullRequestTarget,
  repository: string,
  pullRequest: LivePullRequest,
  method: MergeMethod,
): string[] {
  const path = `${repository}/${target.gitHost === 'github' ? 'pulls' : 'merge_requests'}/${String(pullRequest.number)}/merge`;
  if (target.gitHost === 'github') {
    return [
      'api',
      '--method',
      'PUT',
      '--raw-field',
      `merge_method=${method}`,
      '--raw-field',
      `sha=${pullRequest.headSha}`,
      path,
    ];
  }
  return [
    'api',
    '--method',
    'PUT',
    '--raw-field',
    `sha=${pullRequest.headSha}`,
    '--field',
    'should_remove_source_branch=true',
    '--field',
    `squash=${String(method === 'squash')}`,
    path,
  ];
}

async function read(
  cli: IssueCli,
  target: PullRequestTarget,
  repository: string,
  { number, timeoutMs }: { number: number; timeoutMs: number },
): Promise<HostOutcome<LivePullRequest | null>> {
  const github = target.gitHost === 'github';
  const result = await cli(
    github
      ? [
          'pr',
          'view',
          '--repo',
          target.path,
          '--json',
          GITHUB_PULL_REQUEST_FIELDS,
          String(number),
        ]
      : ['api', `${repository}/merge_requests/${String(number)}`],
  );
  if (!result.ok)
    return { ok: false, error: failed(target, result, timeoutMs) };
  const found = github
    ? githubPullRequest(result.value)
    : gitlabPullRequest(result.value);
  return found === undefined ? unexpected(target) : { ok: true, value: found };
}

async function merge(
  cli: IssueCli,
  target: PullRequestTarget,
  repository: string,
  {
    pullRequest,
    method,
    timeoutMs,
  }: { pullRequest: LivePullRequest; method: MergeMethod; timeoutMs: number },
): Promise<MergeOutcome> {
  const result = await cli(mergeArgs(target, repository, pullRequest, method));
  if (!result.ok) {
    return result.status === 409
      ? { ok: false, changed: true }
      : { ok: false, changed: false, error: failed(target, result, timeoutMs) };
  }
  if (target.gitHost === 'github' && !pullRequest.fork) {
    await cli([
      'api',
      '--method',
      'DELETE',
      `${repository}/git/refs/heads/${branchPath(pullRequest.branch)}`,
    ]);
  }
  return { ok: true };
}

const NOT_FOUND: { ok: false; error: string } = {
  ok: false,
  error: REPOSITORY_NOT_FOUND,
};

export function pullRequestHost(
  cli: IssueCli,
  target: PullRequestTarget,
  timeoutMs: number,
): PullRequestHost {
  const repository = endpoints(target)?.repository;
  if (repository === undefined) {
    return {
      read: () => Promise.resolve(NOT_FOUND),
      merge: () => Promise.resolve({ ...NOT_FOUND, changed: false }),
      comment: () => Promise.resolve(NOT_FOUND),
    };
  }
  return {
    read: (number) => read(cli, target, repository, { number, timeoutMs }),
    merge: (pullRequest, method) =>
      merge(cli, target, repository, { pullRequest, method, timeoutMs }),
    comment: (pullRequest, body) =>
      postComment(
        cli,
        { ...target, issue: pullRequest.number, issueUrl: pullRequest.url },
        {
          base: `${repository}/${target.gitHost === 'github' ? 'issues' : 'merge_requests'}/${String(pullRequest.number)}`,
          body,
          refusal: (result) => failed(target, result, timeoutMs),
        },
      ),
  };
}
