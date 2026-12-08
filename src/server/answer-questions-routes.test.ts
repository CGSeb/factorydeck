import { eq } from 'drizzle-orm';
import { describe, expect, it } from 'vitest';
import { gitHostProject, project } from '../db/schema.ts';
import {
  BARE,
  LAB,
  LAB_ISSUE,
  LABELS,
  SHOP,
  SHOP_ISSUE,
  answersTest,
} from '../test/answers.ts';
import { addKeyIssue } from '../test/key-issue.ts';

const t = answersTest();

const HANGING_HOST_MS = 200;

const SHOP_PAGE = (page: number) =>
  `${SHOP_ISSUE}/12/comments?per_page=100&page=${String(page)}`;
const LAB_PAGE = (page: number) =>
  `${LAB_ISSUE}/12/notes?per_page=100&page=${String(page)}&sort=asc&order_by=created_at`;

function githubComment(id: number, createdAt: string, body: string) {
  return {
    id,
    html_url: `https://github.com/owner/shop/issues/12#issuecomment-${String(id)}`,
    user: { login: 'factory-bot' },
    created_at: createdAt,
    body,
  };
}

describe('GET /api/features/<n>/questions', () => {
  it('reads every page on GitHub and answers the questions comment', async () => {
    await t.waiting(SHOP, 12);
    const early = Array.from({ length: 100 }, (_, index) =>
      githubComment(index + 1, '2026-03-12T08:00:00Z', `old ${String(index)}`),
    );
    await t.fake.answer(SHOP_PAGE(1), { status: 200, body: early });
    await t.fake.answer(SHOP_PAGE(2), {
      status: 200,
      body: [
        githubComment(500, '2026-03-12T09:00:00Z', 'Which colour?'),
        githubComment(501, '2026-03-12T09:05:00Z', 'A reply'),
      ],
    });
    const answer = await t.get('/api/features/12/questions?project=shop');
    expect(answer).toEqual({
      status: 200,
      body: {
        questions: {
          url: 'https://github.com/owner/shop/issues/12#issuecomment-500',
          author: 'factory-bot',
          createdAt: '2026-03-12T09:00:00.000Z',
          body: 'Which colour?',
        },
        gitHost: 'github',
        tracker: null,
      },
    });
    const calls = await t.fake.calls();
    expect(calls.map((call) => call.args)).toEqual([
      ['api', '--hostname', 'github.com', SHOP_PAGE(1)],
      ['api', '--hostname', 'github.com', SHOP_PAGE(2)],
    ]);
    for (const call of calls) {
      expect(call.env['GH_TOKEN']).toBe('ghp_shop');
      expect(call.env['GH_PROMPT_DISABLED']).toBe('1');
      expect(call.env['SECRET_OF_THE_SERVER']).toBeUndefined();
    }
  });

  it('skips GitLab system and internal notes and links the note', async () => {
    await t.waiting(LAB, 12);
    const long = 'x'.repeat(70_000);
    await t.fake.answer(LAB_PAGE(1), {
      status: 200,
      body: [
        {
          id: 7,
          author: null,
          created_at: '2026-03-12T08:30:00.123Z',
          body: long,
          system: false,
        },
        {
          id: 8,
          author: { username: 'lab-bot' },
          created_at: '2026-03-12T08:40:00Z',
          body: 'added ~agent:needs-spec label',
          system: true,
        },
        {
          id: 9,
          author: { username: 'lab-bot' },
          created_at: '2026-03-12T08:50:00Z',
          body: 'A private note',
          internal: true,
        },
      ],
    });
    const answer = await t.get(
      '/api/features/12/questions?project=lab',
      t.bob.cookie,
    );
    expect(answer).toEqual({
      status: 200,
      body: {
        questions: {
          url: 'https://git.example.test/group/lab/-/issues/12#note_7',
          author: null,
          createdAt: '2026-03-12T08:30:00.123Z',
          body: 'x'.repeat(65_536),
        },
        gitHost: 'gitlab',
        tracker: null,
      },
    });
    const [call] = await t.fake.calls();
    expect(call?.cli).toBe('glab');
    expect(call?.args).toEqual([
      'api',
      '--hostname',
      'git.example.test',
      LAB_PAGE(1),
    ]);
    expect(call?.env['GITLAB_TOKEN']).toBe('glpat_lab');
  });

  it('answers null without calling the git host when the issue is not at Needs spec', async () => {
    await t.issue(SHOP, 3, { labels: [LABELS.ready] });
    await t.issue(SHOP, 4, {
      state: 'closed',
      labels: [LABELS.needs_spec],
    });
    for (const issue of [3, 4]) {
      expect(
        await t.get(`/api/features/${String(issue)}/questions?project=shop`),
      ).toEqual({
        status: 200,
        body: { questions: null, gitHost: 'github', tracker: null },
      });
    }
    await t.waiting(SHOP, 5);
    await t.h.db
      .update(gitHostProject)
      .set({ stageLabels: null })
      .where(eq(gitHostProject.remote, SHOP));
    expect(await t.get('/api/features/5/questions?project=shop')).toEqual({
      status: 200,
      body: { questions: null, gitHost: 'github', tracker: null },
    });
    expect(await t.fake.calls()).toEqual([]);
  });

  it('answers null when no comment comes before the label', async () => {
    await t.waiting(SHOP, 12);
    await t.fake.answer(SHOP_PAGE(1), {
      status: 200,
      body: [githubComment(1, '2026-03-12T09:30:00Z', 'A reply')],
    });
    expect(await t.get('/api/features/12/questions?project=shop')).toEqual({
      status: 200,
      body: { questions: null, gitHost: 'github', tracker: null },
    });
  });

  it.each([
    '',
    'project=',
    'project=Shop',
    'project=%20shop',
    'project=nowhere',
  ])('answers Project not found for %j', async (query) => {
    expect(await t.get(`/api/features/0/questions?${query}`)).toEqual({
      status: 404,
      body: { error: 'Project not found' },
    });
  });

  it.each([
    '0',
    '01',
    '-1',
    '1.5',
    'abc',
    '2147483648',
    '99',
    '012',
    'eng-12',
    '%2312',
    'ENG-123',
  ])('answers Issue not found for %j', async (issue) => {
    await t.waiting(LAB, 99);
    await addKeyIssue(t.h.db, SHOP, 'ENG-123', ['spec', LABELS.needs_spec]);
    expect(
      await t.get(`/api/features/${issue}/questions?project=shop`),
    ).toEqual({ status: 404, body: { error: 'Issue not found' } });
  });

  it('answers 409 without a usable token', async () => {
    await t.waiting(BARE, 1);
    expect(await t.get('/api/features/1/questions?project=bare')).toEqual({
      status: 409,
      body: { error: 'No git host token for Bare' },
    });
    await t.waiting(SHOP, 1);
    await t.h.db
      .update(project)
      .set({ tokenCiphertext: 'v1:broken' })
      .where(eq(project.slug, 'shop'));
    expect(await t.get('/api/features/1/questions?project=shop')).toEqual({
      status: 409,
      body: { error: 'Token cannot be decrypted: set it again' },
    });
    expect(await t.fake.calls()).toEqual([]);
  });

  it.each([
    [{ status: 401 }, 'Bad token'],
    [{ status: 404 }, 'gh: Not Found (HTTP 404)'],
    [{ status: 403 }, 'gh: Forbidden (HTTP 403)'],
    [
      { stderr: 'error connecting to github.com' },
      'Could not reach github.com',
    ],
    [{ hang: true }, 'Could not reach github.com'],
  ] as const)(
    'answers 502 when the git host answers %j',
    async (reply, error) => {
      await t.waiting(SHOP, 12);
      if ('hang' in reply) {
        t.h.hostCliOptions = {
          ...t.h.hostCliOptions,
          timeoutMs: HANGING_HOST_MS,
        };
      }
      await t.fake.answer(SHOP_PAGE(1), reply);
      expect(await t.get('/api/features/12/questions?project=shop')).toEqual({
        status: 502,
        body: { error },
      });
    },
  );

  it('shares one time budget across every page of comments', async () => {
    await t.waiting(SHOP, 12);
    const full = Array.from({ length: 100 }, (_, index) =>
      githubComment(index + 1, '2026-03-12T08:00:00Z', 'old'),
    );
    await t.fake.answer(SHOP_PAGE(1), { status: 200, body: full });
    await t.fake.answer(SHOP_PAGE(2), { status: 200, body: [] });
    expect(await t.get('/api/features/12/questions?project=shop')).toEqual({
      status: 200,
      body: {
        questions: expect.objectContaining({ body: 'old' }) as unknown,
        gitHost: 'github',
        tracker: null,
      },
    });
    const pages = (await t.hostCalls()).map((args) => args.at(-1));
    expect(pages).toEqual([SHOP_PAGE(1), SHOP_PAGE(2)]);
    t.h.hostCliOptions = { ...t.h.hostCliOptions, timeoutMs: 1 };
    expect(await t.get('/api/features/12/questions?project=shop')).toEqual({
      status: 502,
      body: { error: 'Could not reach github.com' },
    });
  });

  it('names a missing CLI', async () => {
    await t.waiting(SHOP, 12);
    t.h.hostCliOptions = {
      ...t.h.hostCliOptions,
      commands: { github: '/nowhere/gh' },
    };
    expect(await t.get('/api/features/12/questions?project=shop')).toEqual({
      status: 502,
      body: { error: 'gh not found on the server' },
    });
  });

  it('answers 401 signed out and 503 while the database is unreachable', async () => {
    await t.waiting(SHOP, 12);
    expect(
      await t.get('/api/features/12/questions?project=shop', null),
    ).toEqual({
      status: 401,
      body: { error: 'Not signed in' },
    });
    const response = await t.h
      .app(false)
      .request('/api/features/12/questions?project=shop', {
        headers: { cookie: t.ada.cookie },
      });
    expect(response.status).toBe(503);
  });
});
