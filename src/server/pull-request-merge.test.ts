import { describe, expect, it } from 'vitest';
import { LAB, SHOP, answersTest } from '../test/answers.ts';
import {
  GITHUB_BRANCH,
  GITHUB_MERGE,
  LAB_PROJECT,
  SHA,
  SHOP_REPO,
  githubMergeReady,
  githubView,
  gitlabLive,
  mergeMethod,
  pullRequestCalls,
  stored,
} from '../test/pull-requests.ts';

const t = answersTest();
const { merge } = pullRequestCalls(t);

const GITLAB_MERGE = `${LAB_PROJECT}/merge_requests/7/merge`;
const MERGED = { status: 200, body: { merged: true } };

async function labReady(overrides: Record<string, unknown> = {}) {
  await t.issue(LAB, 12);
  await stored(t, LAB, 7);
  await gitlabLive(t, 7, overrides);
  await t.fake.answer(GITLAB_MERGE, { status: 200, body: { state: 'merged' } });
}

function githubMergeCall(method: string): string[] {
  return [
    'api',
    '--hostname',
    'github.com',
    '--method',
    'PUT',
    '--raw-field',
    `merge_method=${method}`,
    '--raw-field',
    `sha=${SHA}`,
    GITHUB_MERGE,
  ];
}

const DELETE_BRANCH = [
  'api',
  '--hostname',
  'github.com',
  '--method',
  'DELETE',
  GITHUB_BRANCH,
];

describe('POST /api/features/<n>/merge on GitHub', () => {
  it('merges with each merge method, then deletes the branch', async () => {
    await githubMergeReady(t);
    await t.fake.answer(GITHUB_BRANCH, { status: 200, text: '' });
    for (const method of ['squash', 'merge', 'rebase', null]) {
      await mergeMethod(t, SHOP, method);
      expect(await merge(12, { headSha: SHA, extra: 1 })).toEqual(MERGED);
    }
    expect(await t.hostCalls()).toEqual(
      ['squash', 'merge', 'rebase', 'squash'].flatMap((method) => [
        githubView(40),
        githubMergeCall(method),
        DELETE_BRANCH,
      ]),
    );
    expect(await t.jobs()).toEqual([]);
  });

  it('answers 200 when the branch is already gone or cannot be deleted', async () => {
    await githubMergeReady(t);
    await t.fake.answer(GITHUB_BRANCH, {
      stderr: 'gh: Reference does not exist (HTTP 422)',
    });
    expect(await merge(12, { headSha: SHA })).toEqual(MERGED);
    await t.fake.answer(GITHUB_BRANCH, { status: 500 });
    expect(await merge(12, { headSha: SHA })).toEqual(MERGED);
    await t.fake.answer(GITHUB_BRANCH, { status: 403 });
    expect(await merge(12, { headSha: SHA })).toEqual(MERGED);
    expect(
      (await t.hostCalls()).filter((args) => args.at(-1) === GITHUB_BRANCH),
    ).toHaveLength(3);
  });

  it('leaves the branch of a fork alone', async () => {
    await githubMergeReady(t, { isCrossRepository: true });
    expect(await merge(12, { headSha: SHA })).toEqual(MERGED);
    expect(await t.hostCalls()).toEqual([
      githubView(40),
      githubMergeCall('squash'),
    ]);
  });

  it('encodes each segment of the branch', async () => {
    await githubMergeReady(t, { headRefName: 'feat/a b#1' });
    expect(await merge(12, { headSha: SHA })).toEqual(MERGED);
    expect((await t.hostCalls()).at(-1)?.at(-1)).toBe(
      `${SHOP_REPO}/git/refs/heads/feat/a%20b%231`,
    );
  });

  it('merges with no checks and an uncomputed mergeable state', async () => {
    await githubMergeReady(t, { statusCheckRollup: [], mergeable: 'UNKNOWN' });
    expect(await merge(12, { headSha: SHA })).toEqual(MERGED);
  });

  it('lets a manager merge', async () => {
    await githubMergeReady(t);
    expect(await merge(12, { headSha: SHA }, 'shop', t.bob.cookie)).toEqual(
      MERGED,
    );
  });
});

describe('POST /api/features/<n>/merge on GitLab', () => {
  it('merges with the squash flag of each merge method and removes the branch', async () => {
    await labReady();
    for (const method of ['squash', 'merge', 'rebase', null]) {
      await mergeMethod(t, LAB, method);
      expect(await merge(12, { headSha: SHA }, 'lab')).toEqual(MERGED);
    }
    const merges = (await t.hostCalls()).filter(
      (args) => args.at(-1) === GITLAB_MERGE,
    );
    expect(merges).toEqual(
      ['true', 'false', 'false', 'true'].map((squash) => [
        'api',
        '--hostname',
        'git.example.test',
        '--method',
        'PUT',
        '--raw-field',
        `sha=${SHA}`,
        '--field',
        'should_remove_source_branch=true',
        '--field',
        `squash=${squash}`,
        GITLAB_MERGE,
      ]),
    );
    expect(await t.hostCalls()).toHaveLength(8);
  });

  it('answers 409 when GitLab says the SHA moved, 502 for its other refusals', async () => {
    await labReady();
    await t.fake.answer(GITLAB_MERGE, { status: 409 });
    expect(await merge(12, { headSha: SHA }, 'lab')).toEqual({
      status: 409,
      body: { error: 'The pull request changed: reload it' },
    });
    await t.fake.answer(GITLAB_MERGE, {
      stderr: 'glab: 406 Branch cannot be merged (HTTP 406)',
    });
    expect(await merge(12, { headSha: SHA }, 'lab')).toEqual({
      status: 502,
      body: { error: 'glab: 406 Branch cannot be merged (HTTP 406)' },
    });
  });

  it('refuses a draft, pending checks and conflicts', async () => {
    const cases: [Record<string, unknown>, string][] = [
      [{ draft: true }, 'The pull request is a draft'],
      [{ head_pipeline: { status: 'manual' } }, 'Checks have not passed'],
      [
        { detailed_merge_status: 'conflict' },
        'The pull request cannot be merged',
      ],
    ];
    await labReady();
    for (const [row, error] of cases) {
      await gitlabLive(t, 7, row);
      expect(await merge(12, { headSha: SHA }, 'lab')).toEqual({
        status: 409,
        body: { error },
      });
    }
    expect(
      (await t.hostCalls()).filter((args) => args.at(-1) === GITLAB_MERGE),
    ).toEqual([]);
  });
});
