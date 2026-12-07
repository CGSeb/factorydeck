import { describe, expect, it } from 'vitest';
import { BARE, SHOP, answersTest } from '../test/answers.ts';
import {
  GITHUB_BRANCH,
  GITHUB_MERGE,
  SHA,
  githubLive,
  githubMergeReady,
  pullRequestCalls,
  stored,
} from '../test/pull-requests.ts';
import { addKeyIssue } from '../test/key-issue.ts';

const t = answersTest();
const { merge } = pullRequestCalls(t);

describe('POST /api/features/<n>/merge refusals', () => {
  it('refuses in order before calling the git host', async () => {
    await t.issue(SHOP, 12);
    await t.issue(SHOP, 13);
    await t.issue(SHOP, 14);
    await t.issue(SHOP, 15);
    await t.issue(BARE, 1);
    await stored(t, SHOP, 41, { closes: [14] });
    await stored(t, SHOP, 42, { closes: [15] });
    await stored(t, SHOP, 43, { closes: [13], state: 'merged' });
    await stored(t, BARE, 3, { closes: [1] });
    const queued = await t.addJob(t.ids.shop, 14, 'queued');
    const running = await t.addJob(t.ids.shop, 15, 'running');
    await addKeyIssue(t.h.db, SHOP, 'ENG-123');
    const cases: [number | string, string, unknown, unknown, number][] = [
      [12, 'shop', {}, { error: 'headSha is required' }, 400],
      [12, 'shop', { headSha: 7 }, { error: 'headSha is required' }, 400],
      [12, 'shop', { headSha: '' }, { error: 'headSha is required' }, 400],
      [12, 'shop', '{oops', { error: 'headSha is required' }, 400],
      [12, 'Shop', { headSha: SHA }, { error: 'Project not found' }, 404],
      ['abc', 'shop', { headSha: SHA }, { error: 'Issue not found' }, 404],
      ['012', 'shop', { headSha: SHA }, { error: 'Issue not found' }, 404],
      ['eng-12', 'shop', { headSha: SHA }, { error: 'Issue not found' }, 404],
      ['%2312', 'shop', { headSha: SHA }, { error: 'Issue not found' }, 404],
      ['ENG-123', 'shop', { headSha: SHA }, { error: 'Issue not found' }, 404],
      [99, 'shop', { headSha: SHA }, { error: 'Issue not found' }, 404],
      [
        12,
        'shop',
        { headSha: SHA },
        { error: 'No open pull request for issue #12' },
        404,
      ],
      [
        13,
        'shop',
        { headSha: SHA },
        { error: 'No open pull request for issue #13' },
        404,
      ],
      [
        14,
        'shop',
        { headSha: SHA },
        { error: 'Issue #14 already has a job', jobId: queued },
        409,
      ],
      [
        15,
        'shop',
        { headSha: SHA },
        { error: 'Issue #15 already has a job', jobId: running },
        409,
      ],
      [
        1,
        'bare',
        { headSha: SHA },
        { error: 'No git host token for Bare' },
        409,
      ],
    ];
    for (const [issue, slug, body, expected, status] of cases) {
      expect(await merge(issue, body, slug)).toEqual({
        status,
        body: expected,
      });
    }
    expect(await t.fake.calls()).toEqual([]);
  });

  it('refuses a moved head, a draft, checks not passed and conflicts in order', async () => {
    await githubMergeReady(t);
    const cases: [Record<string, unknown>, string][] = [
      [
        { headRefOid: 'fedcba98', isDraft: true },
        'The pull request changed: reload it',
      ],
      [
        {
          isDraft: true,
          statusCheckRollup: [{ status: 'COMPLETED', conclusion: 'FAILURE' }],
        },
        'The pull request is a draft',
      ],
      [
        {
          statusCheckRollup: [{ status: 'COMPLETED', conclusion: 'FAILURE' }],
          mergeable: 'CONFLICTING',
        },
        'Checks have not passed',
      ],
      [
        { statusCheckRollup: [{ status: 'IN_PROGRESS', conclusion: '' }] },
        'Checks have not passed',
      ],
      [{ mergeable: 'CONFLICTING' }, 'The pull request cannot be merged'],
    ];
    for (const [row, error] of cases) {
      await githubLive(t, 40, row);
      expect(await merge(12, { headSha: SHA })).toEqual({
        status: 409,
        body: { error },
      });
    }
    expect(
      (await t.hostCalls()).filter((args) => args.at(-1) === GITHUB_MERGE),
    ).toEqual([]);
  });

  it('answers 404 when the git host says the pull request is no longer open', async () => {
    await githubMergeReady(t, { state: 'MERGED' });
    expect(await merge(12, { headSha: SHA })).toEqual({
      status: 404,
      body: { error: 'No open pull request for issue #12' },
    });
  });

  it('answers 409 when GitHub says the head moved, 502 for its other refusals', async () => {
    await githubMergeReady(t);
    await t.fake.answer(GITHUB_MERGE, {
      stderr:
        'gh: Head branch was modified. Review and try the merge again. (HTTP 409)',
    });
    expect(await merge(12, { headSha: SHA })).toEqual({
      status: 409,
      body: { error: 'The pull request changed: reload it' },
    });
    await t.fake.answer(GITHUB_MERGE, {
      stderr: 'gh: Required status check "Audit" is expected. (HTTP 405)',
    });
    expect(await merge(12, { headSha: SHA })).toEqual({
      status: 502,
      body: {
        error: 'gh: Required status check "Audit" is expected. (HTTP 405)',
      },
    });
    await t.fake.answer(GITHUB_MERGE, { status: 401 });
    expect(await merge(12, { headSha: SHA })).toEqual({
      status: 502,
      body: { error: 'Bad token' },
    });
    expect(
      (await t.hostCalls()).filter((args) => args.at(-1) === GITHUB_BRANCH),
    ).toEqual([]);
  });

  it('answers 502 with the timeout message when the merge does not answer', async () => {
    await githubMergeReady(t);
    await t.fake.answer(GITHUB_MERGE, { hang: true });
    t.h.hostCliOptions = { ...t.h.hostCliOptions, timeoutMs: 300 };
    expect(await merge(12, { headSha: SHA })).toEqual({
      status: 502,
      body: {
        error: expect.stringMatching(
          /^gh did not answer within \d+ seconds$/,
        ) as unknown,
      },
    });
  });

  it('runs two merges sent at once one after the other', async () => {
    await githubMergeReady(t);
    const [first, second] = await Promise.all([
      merge(12, { headSha: SHA }),
      merge(12, { headSha: SHA }, 'shop', t.bob.cookie),
    ]);
    expect([first?.status, second?.status]).toEqual([200, 200]);
    const order = (await t.hostCalls()).map((args) => args.at(-1));
    expect(order).toEqual([
      '40',
      GITHUB_MERGE,
      GITHUB_BRANCH,
      '40',
      GITHUB_MERGE,
      GITHUB_BRANCH,
    ]);
  });
});
