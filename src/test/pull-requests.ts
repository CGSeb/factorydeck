import { eq } from 'drizzle-orm';
import { gitHostProject, gitHostRequest } from '../db/schema.ts';
import { GITHUB_PULL_REQUEST_FIELDS } from '../git-host/pull-request-host.ts';
import { type Answer, type AnswersTest, LAB, SHOP } from './answers.ts';
import { START } from './auth-app.ts';

export const SHA = '0123abcd';
export const SHOP_REPO = 'repos/owner/shop';
export const LAB_PROJECT = 'projects/group%2Flab';
export const SHOP_PR_URL = 'https://github.com/owner/shop/pull/40';
export const LAB_MR_URL =
  'https://git.example.test/group/lab/-/merge_requests/7';

export function stored(
  t: AnswersTest,
  remote: string,
  number: number,
  options: {
    closes?: number[];
    state?: string;
    createdAt?: Date;
    url?: string;
  } = {},
): Promise<unknown> {
  return t.h.db.insert(gitHostRequest).values({
    remote,
    number,
    title: `Request ${String(number)}`,
    state: options.state ?? 'open',
    draft: false,
    headBranch: `feat/${String(number)}`,
    url:
      options.url ??
      (remote === LAB
        ? `https://${remote}/-/merge_requests/${String(number)}`
        : `https://${remote}/pull/${String(number)}`),
    createdAt: options.createdAt ?? START,
    updatedAt: START,
    closes: (options.closes ?? [12]).map(String),
    checks: 'passing',
  });
}

export async function mergeMethod(
  t: AnswersTest,
  remote: string,
  method: string | null,
): Promise<void> {
  await t.h.db
    .update(gitHostProject)
    .set({ mergeMethod: method })
    .where(eq(gitHostProject.remote, remote));
}

export function githubRow(
  number: number,
  overrides: Record<string, unknown> = {},
): Record<string, unknown> {
  return {
    number,
    title: `Build ${String(number)}`,
    url: `https://github.com/owner/shop/pull/${String(number)}`,
    state: 'OPEN',
    isDraft: false,
    mergeable: 'MERGEABLE',
    headRefOid: SHA,
    headRefName: 'feat/12-shop',
    isCrossRepository: false,
    statusCheckRollup: [
      { __typename: 'CheckRun', status: 'COMPLETED', conclusion: 'SUCCESS' },
    ],
    ...overrides,
  };
}

export function gitlabRow(
  number: number,
  overrides: Record<string, unknown> = {},
): Record<string, unknown> {
  return {
    iid: number,
    title: `Build ${String(number)}`,
    web_url: `https://git.example.test/group/lab/-/merge_requests/${String(number)}`,
    state: 'opened',
    draft: false,
    sha: SHA,
    source_branch: 'feat/12-lab',
    source_project_id: 5,
    target_project_id: 5,
    has_conflicts: false,
    detailed_merge_status: 'mergeable',
    head_pipeline: { status: 'success' },
    ...overrides,
  };
}

export function githubView(number: number): string[] {
  return [
    'pr',
    'view',
    '--repo',
    'owner/shop',
    '--json',
    GITHUB_PULL_REQUEST_FIELDS,
    String(number),
  ];
}

export function githubLive(
  t: AnswersTest,
  number: number,
  overrides: Record<string, unknown> = {},
): Promise<void> {
  return t.fake.answer(String(number), {
    status: 200,
    body: githubRow(number, overrides),
  });
}

export function gitlabLive(
  t: AnswersTest,
  number: number,
  overrides: Record<string, unknown> = {},
): Promise<void> {
  return t.fake.answer(`${LAB_PROJECT}/merge_requests/${String(number)}`, {
    status: 200,
    body: gitlabRow(number, overrides),
  });
}

export interface PullRequestCalls {
  get: (issue: number | string, project?: string) => Promise<Answer>;
  merge: (
    issue: number | string,
    body: unknown,
    project?: string,
    cookie?: string,
  ) => Promise<Answer>;
  changes: (
    issue: number | string,
    body: unknown,
    project?: string,
    cookie?: string,
  ) => Promise<Answer>;
}

export function pullRequestCalls(t: AnswersTest): PullRequestCalls {
  return {
    get: (issue, project = 'shop') =>
      t.get(`/api/features/${String(issue)}/pull-request?project=${project}`),
    merge: (issue, body, project = 'shop', cookie) =>
      t.post(
        `/api/features/${String(issue)}/merge?project=${project}`,
        body,
        cookie,
      ),
    changes: (issue, body, project = 'shop', cookie) =>
      t.post(
        `/api/features/${String(issue)}/changes?project=${project}`,
        body,
        cookie,
      ),
  };
}

export const GITHUB_MERGE = `${SHOP_REPO}/pulls/40/merge`;
export const GITHUB_BRANCH = `${SHOP_REPO}/git/refs/heads/feat/12-shop`;

export async function githubMergeReady(
  t: AnswersTest,
  overrides: Record<string, unknown> = {},
): Promise<void> {
  await t.issue(SHOP, 12);
  await stored(t, SHOP, 40);
  await githubLive(t, 40, overrides);
  await t.fake.answer(GITHUB_MERGE, {
    status: 200,
    body: { merged: true, sha: 'f00d' },
  });
}
