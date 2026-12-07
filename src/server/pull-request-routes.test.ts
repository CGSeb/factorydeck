import { describe, expect, it } from 'vitest';
import { BARE, LAB, SHOP, answersTest } from '../test/answers.ts';
import { DAY_MS, START } from '../test/auth-app.ts';
import {
  LAB_PROJECT,
  SHA,
  githubLive,
  githubView,
  gitlabLive,
  mergeMethod,
  pullRequestCalls,
  stored,
} from '../test/pull-requests.ts';
import { addKeyIssue } from '../test/key-issue.ts';

const t = answersTest();
const { get } = pullRequestCalls(t);

function shopView(number: number, overrides: Record<string, unknown> = {}) {
  return {
    number,
    url: `https://github.com/owner/shop/pull/${String(number)}`,
    title: `Build ${String(number)}`,
    state: 'open',
    draft: false,
    mergeable: true,
    checks: 'passing',
    headSha: SHA,
    mergeMethod: 'squash',
    ...overrides,
  };
}

describe('GET /api/features/<n>/pull-request', () => {
  it('reads the open pull request live from GitHub', async () => {
    await t.issue(SHOP, 12);
    await stored(t, SHOP, 40);
    await githubLive(t, 40);
    expect(await get(12)).toEqual({
      status: 200,
      body: { pullRequest: shopView(40) },
    });
    const calls = await t.fake.calls();
    expect(calls.map((call) => call.args)).toEqual([githubView(40)]);
    expect(calls[0]?.env['GH_TOKEN']).toBe('ghp_shop');
    expect(calls[0]?.env['GH_PROMPT_DISABLED']).toBe('1');
  });

  it('reads it again on every call', async () => {
    await t.issue(SHOP, 12);
    await stored(t, SHOP, 40);
    await githubLive(t, 40);
    await get(12);
    await githubLive(t, 40, { isDraft: true, headRefOid: 'fedcba98' });
    expect(await get(12)).toEqual({
      status: 200,
      body: {
        pullRequest: shopView(40, {
          state: 'draft',
          draft: true,
          headSha: 'fedcba98',
        }),
      },
    });
    expect(await t.fake.calls()).toHaveLength(2);
  });

  it('takes the newest stored open request, then the highest number', async () => {
    await t.issue(SHOP, 12);
    await stored(t, SHOP, 40);
    await stored(t, SHOP, 41, {
      createdAt: new Date(START.getTime() + DAY_MS),
    });
    await stored(t, SHOP, 42, {
      createdAt: new Date(START.getTime() + DAY_MS),
    });
    await stored(t, SHOP, 43, {
      createdAt: new Date(START.getTime() + 2 * DAY_MS),
      state: 'merged',
    });
    await stored(t, SHOP, 44, {
      createdAt: new Date(START.getTime() + 2 * DAY_MS),
      closes: [13],
    });
    await githubLive(t, 42);
    expect(await get(12)).toMatchObject({
      status: 200,
      body: { pullRequest: { number: 42 } },
    });
    expect((await t.hostCalls()).map((args) => args.at(-1))).toEqual(['42']);
  });

  it('answers null once the git host says it is no longer open, without trying the next one', async () => {
    await t.issue(SHOP, 12);
    await stored(t, SHOP, 40);
    await stored(t, SHOP, 41, {
      createdAt: new Date(START.getTime() + DAY_MS),
    });
    await githubLive(t, 41, { state: 'MERGED' });
    await githubLive(t, 40);
    expect(await get(12)).toEqual({ status: 200, body: { pullRequest: null } });
    await githubLive(t, 41, { state: 'CLOSED' });
    expect(await get(12)).toEqual({ status: 200, body: { pullRequest: null } });
    expect((await t.hostCalls()).map((args) => args.at(-1))).toEqual([
      '41',
      '41',
    ]);
  });

  it('answers null without a stored open request, for a closed issue too', async () => {
    await t.issue(SHOP, 12, { state: 'closed' });
    await stored(t, SHOP, 40, { state: 'closed' });
    expect(await get(12)).toEqual({ status: 200, body: { pullRequest: null } });
    expect(await t.fake.calls()).toEqual([]);
  });

  it('reads a closed issue whose pull request is still open', async () => {
    await t.issue(SHOP, 12, { state: 'closed' });
    await stored(t, SHOP, 40);
    await githubLive(t, 40);
    expect(await get(12)).toEqual({
      status: 200,
      body: { pullRequest: shopView(40) },
    });
  });

  it('maps GitHub mergeable and checks', async () => {
    await t.issue(SHOP, 12);
    await stored(t, SHOP, 40);
    const cases: [Record<string, unknown>, Record<string, unknown>][] = [
      [{ mergeable: 'CONFLICTING' }, { mergeable: false }],
      [{ mergeable: 'UNKNOWN' }, { mergeable: null }],
      [{ mergeable: 'MERGEABLE' }, { mergeable: true }],
      [{ statusCheckRollup: [] }, { checks: 'none' }],
      [
        {
          statusCheckRollup: [
            { status: 'COMPLETED', conclusion: 'SUCCESS' },
            { status: 'COMPLETED', conclusion: 'FAILURE' },
          ],
        },
        { checks: 'failing' },
      ],
      [
        { statusCheckRollup: [{ status: 'IN_PROGRESS', conclusion: '' }] },
        { checks: 'pending' },
      ],
      [{ statusCheckRollup: [{ state: 'PENDING' }] }, { checks: 'pending' }],
    ];
    for (const [row, expected] of cases) {
      await githubLive(t, 40, row);
      expect(await get(12)).toEqual({
        status: 200,
        body: { pullRequest: shopView(40, expected) },
      });
    }
  });

  it('reads a GitLab merge request with the stored merge method', async () => {
    await mergeMethod(t, LAB, 'rebase');
    await t.issue(LAB, 12);
    await stored(t, LAB, 7);
    const base = {
      number: 7,
      url: 'https://git.example.test/group/lab/-/merge_requests/7',
      title: 'Build 7',
      state: 'open',
      draft: false,
      mergeable: true,
      checks: 'passing',
      headSha: SHA,
      mergeMethod: 'rebase',
    };
    const cases: [Record<string, unknown>, Record<string, unknown>][] = [
      [{}, {}],
      [{ draft: true }, { draft: true, state: 'draft' }],
      [{ work_in_progress: true }, { draft: true, state: 'draft' }],
      [{ has_conflicts: true }, { mergeable: false }],
      [{ detailed_merge_status: 'conflict' }, { mergeable: false }],
      [{ detailed_merge_status: 'checking' }, { mergeable: null }],
      [{ detailed_merge_status: 'unchecked' }, { mergeable: null }],
      [{ detailed_merge_status: 'preparing' }, { mergeable: null }],
      [{ detailed_merge_status: 'approvals_syncing' }, { mergeable: null }],
      [{ detailed_merge_status: 'not_approved' }, { mergeable: true }],
      [{ detailed_merge_status: 'need_rebase' }, { mergeable: true }],
      [{ detailed_merge_status: 'blocked_status' }, { mergeable: true }],
      [{ head_pipeline: { status: 'manual' } }, { checks: 'pending' }],
      [{ head_pipeline: { status: 'failed' } }, { checks: 'failing' }],
      [{ head_pipeline: null }, { checks: 'none' }],
    ];
    for (const [row, expected] of cases) {
      await gitlabLive(t, 7, row);
      expect(await get(12, 'lab')).toEqual({
        status: 200,
        body: { pullRequest: { ...base, ...expected } },
      });
    }
    await gitlabLive(t, 7, { state: 'merged' });
    expect(await get(12, 'lab')).toEqual({
      status: 200,
      body: { pullRequest: null },
    });
    expect((await t.hostCalls())[0]).toEqual([
      'api',
      '--hostname',
      'git.example.test',
      `${LAB_PROJECT}/merge_requests/7`,
    ]);
  });

  it('gives each stored merge method, squash when none', async () => {
    await t.issue(SHOP, 12);
    await stored(t, SHOP, 40);
    await githubLive(t, 40);
    for (const method of ['merge', 'rebase', 'squash', null]) {
      await mergeMethod(t, SHOP, method);
      expect(await get(12)).toMatchObject({
        body: { pullRequest: { mergeMethod: method ?? 'squash' } },
      });
    }
  });

  it('refuses in order', async () => {
    await t.issue(SHOP, 12);
    await t.issue(BARE, 1);
    await stored(t, BARE, 3, { closes: [1] });
    await addKeyIssue(t.h.db, SHOP, 'ENG-123');
    const cases: [number | string, string, unknown, number][] = [
      [12, 'Shop', { error: 'Project not found' }, 404],
      [12, '', { error: 'Project not found' }, 404],
      ['abc', 'shop', { error: 'Issue not found' }, 404],
      ['012', 'shop', { error: 'Issue not found' }, 404],
      ['eng-12', 'shop', { error: 'Issue not found' }, 404],
      ['%2312', 'shop', { error: 'Issue not found' }, 404],
      ['ENG-123', 'shop', { error: 'Issue not found' }, 404],
      ['0', 'shop', { error: 'Issue not found' }, 404],
      [2_147_483_648, 'shop', { error: 'Issue not found' }, 404],
      [99, 'shop', { error: 'Issue not found' }, 404],
      [1, 'bare', { error: 'No git host token for Bare' }, 409],
    ];
    for (const [issue, slug, body, status] of cases) {
      expect(await get(issue, slug)).toEqual({ status, body });
    }
    expect(await t.fake.calls()).toEqual([]);
  });

  it('answers 502 with the git host message', async () => {
    await t.issue(SHOP, 12);
    await stored(t, SHOP, 40);
    await t.fake.answer('40', {
      stderr:
        'GraphQL: Could not resolve to a PullRequest (repository.pullRequest)',
    });
    expect(await get(12)).toEqual({
      status: 502,
      body: {
        error:
          'GraphQL: Could not resolve to a PullRequest (repository.pullRequest)',
      },
    });
    await t.fake.answer('40', { status: 401 });
    expect(await get(12)).toEqual({
      status: 502,
      body: { error: 'Bad token' },
    });
  });

  it('lets a manager and a developer read it', async () => {
    await t.issue(SHOP, 12);
    await stored(t, SHOP, 40);
    await githubLive(t, 40);
    const bob = await t.get(
      '/api/features/12/pull-request?project=shop',
      t.bob.cookie,
    );
    expect(bob.status).toBe(200);
    const nobody = await t.get(
      '/api/features/12/pull-request?project=shop',
      null,
    );
    expect(nobody.status).toBe(401);
  });
});
