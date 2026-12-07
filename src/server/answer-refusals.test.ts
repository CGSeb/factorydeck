import { chmod, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { sql } from 'drizzle-orm';
import { describe, expect, it } from 'vitest';
import { gitHostRequest, job } from '../db/schema.ts';
import {
  ADD_LABEL,
  BARE,
  COMMENTS,
  COMMENT_URL,
  LABELS,
  SHOP,
  answerOf,
  answersTest,
  githubAccepts as accepts,
} from '../test/answers.ts';
import { START } from '../test/auth-app.ts';
import { addKeyIssue } from '../test/key-issue.ts';

const t = answersTest({ fresh: true });
const answer = answerOf(t);
const githubAccepts = () => accepts(t.fake);

describe('POST /api/features/<n>/answer refusals', () => {
  it('refuses in order before calling the git host', async () => {
    await t.waiting(SHOP, 12);
    await t.issue(SHOP, 13, { labels: [LABELS.ready] });
    await t.issue(SHOP, 14, { state: 'closed', labels: [LABELS.needs_spec] });
    await t.waiting(SHOP, 15);
    await t.waiting(SHOP, 16);
    await t.waiting(BARE, 1);
    await t.waiting(BARE, 2);
    const queued = await t.addJob(t.ids.shop, 15, 'queued');
    const running = await t.addJob(t.ids.shop, 16, 'running');
    const bareJob = await t.addJob(t.ids.bare, 2, 'queued');
    await t.addJob(t.ids.shop, 13, 'queued');
    await addKeyIssue(t.h.db, SHOP, 'ENG-123', ['spec', LABELS.needs_spec]);
    const cases: [number | string, string, unknown, number][] = [
      [12, 'Shop', { error: 'Project not found' }, 404],
      [12, '', { error: 'Project not found' }, 404],
      ['abc', 'shop', { error: 'Issue not found' }, 404],
      ['012', 'shop', { error: 'Issue not found' }, 404],
      ['eng-12', 'shop', { error: 'Issue not found' }, 404],
      ['%2312', 'shop', { error: 'Issue not found' }, 404],
      ['ENG-123', 'shop', { error: 'Issue not found' }, 404],
      [2_147_483_648, 'shop', { error: 'Issue not found' }, 404],
      [99, 'shop', { error: 'Issue not found' }, 404],
      [1, 'shop', { error: 'Issue not found' }, 404],
      [
        13,
        'shop',
        { error: 'Issue #13 is not waiting for a spec answer' },
        409,
      ],
      [
        14,
        'shop',
        { error: 'Issue #14 is not waiting for a spec answer' },
        409,
      ],
      [
        15,
        'shop',
        { error: 'Issue #15 already has a job', jobId: queued },
        409,
      ],
      [
        16,
        'shop',
        { error: 'Issue #16 already has a job', jobId: running },
        409,
      ],
      [2, 'bare', { error: 'Issue #2 already has a job', jobId: bareJob }, 409],
      [1, 'bare', { error: 'No git host token for Bare' }, 409],
    ];
    for (const [issue, slug, body, status] of cases) {
      expect(await answer(issue, { answer: 'Blue' }, slug)).toEqual({
        status,
        body,
      });
    }
    expect(await t.fake.calls()).toEqual([]);
    expect(await t.jobs()).toHaveLength(4);
  });

  it('refuses an issue whose request merged, whatever its labels', async () => {
    await t.waiting(SHOP, 12);
    await t.h.db.insert(gitHostRequest).values({
      remote: SHOP,
      number: 40,
      title: 'Build it',
      state: 'merged',
      draft: false,
      headBranch: 'feat/12',
      url: 'https://github.com/owner/shop/pull/40',
      createdAt: START,
      mergedAt: START,
      updatedAt: START,
      closes: ['12'],
      checks: 'passing',
    });
    expect(await answer(12, { answer: 'Blue' })).toEqual({
      status: 409,
      body: { error: 'Issue #12 is not waiting for a spec answer' },
    });
  });

  it('does nothing else when the comment is refused', async () => {
    await t.waiting(SHOP, 12);
    await t.fake.answer(COMMENTS, { status: 403 });
    expect(await answer(12, { answer: 'Blue' })).toEqual({
      status: 502,
      body: { error: "Token cannot write to this repository's issues" },
    });
    await t.fake.answer(COMMENTS, { stderr: 'HTTP 422: Validation Failed' });
    expect(await answer(12, { answer: 'Blue' })).toEqual({
      status: 502,
      body: { error: 'HTTP 422: Validation Failed' },
    });
    await t.fake.answer(COMMENTS, { status: 401 });
    expect(await answer(12, { answer: 'Blue' })).toEqual({
      status: 502,
      body: { error: 'Bad token' },
    });
    expect((await t.hostCalls()).map((args) => args.at(-1))).toEqual([
      COMMENTS,
      COMMENTS,
      COMMENTS,
    ]);
    expect(await t.jobs()).toEqual([]);
  });

  it('still queues the job with a warning when the labels cannot move', async () => {
    await t.waiting(SHOP, 12);
    await githubAccepts();
    await t.fake.answer(ADD_LABEL, { status: 403 });
    const sent = await answer(12, { answer: 'Blue' });
    expect(sent).toMatchObject({
      status: 201,
      body: {
        kind: 'answer',
        commentUrl: COMMENT_URL,
        warning:
          "Your answer is posted, but the labels could not be changed: Token cannot write to this repository's issues",
      },
    });
    expect(await t.jobs()).toHaveLength(1);
  });

  it('answers 503 with the comment URL when the database fails after the comment', async () => {
    await t.waiting(SHOP, 12);
    await githubAccepts();
    await t.h.db.execute(sql`
      create function refuse_answer_job() returns trigger
      language plpgsql as $$
      begin
        raise exception 'database went away';
      end $$`);
    await t.h.db.execute(sql`
      create trigger refuse_answer_job before insert on ${job}
      for each row execute function refuse_answer_job()`);
    let checks = 0;
    t.h.databaseUp = () => {
      checks += 1;
      return checks <= 2;
    };
    expect(await answer(12, { answer: 'Blue' })).toEqual({
      status: 503,
      body: {
        status: 'unreachable',
        refreshSeconds: 10,
        commentUrl: COMMENT_URL,
      },
    });
  });

  it('lets one of two answers sent at once through and refuses the other before posting', async () => {
    await t.waiting(SHOP, 12);
    await githubAccepts();
    const [first, second] = await Promise.all([
      answer(12, { answer: 'Blue' }),
      t.post(
        '/api/features/12/answer?project=shop',
        { answer: 'Red' },
        t.bob.cookie,
      ),
    ]);
    const answers = [first, second].sort((a, b) => a.status - b.status);
    const created = answers[0]?.body as { id: number };
    expect(answers).toEqual([
      {
        status: 201,
        body: expect.objectContaining({ kind: 'answer' }) as unknown,
      },
      {
        status: 409,
        body: { error: 'Issue #12 already has a job', jobId: created.id },
      },
    ]);
    const posts = (await t.hostCalls()).filter(
      (args) => args.at(-1) === COMMENTS,
    );
    expect(posts).toHaveLength(1);
  });

  it('answers 409 with the comment URL when a build was queued meanwhile', async () => {
    await t.waiting(SHOP, 12);
    await githubAccepts();
    const slow = join(t.fake.folder, 'slow-gh');
    const started = join(t.fake.folder, 'started');
    const go = join(t.fake.folder, 'go');
    await writeFile(
      slow,
      `#!/bin/sh\ntouch '${started}'\nuntil [ -e '${go}' ]; do sleep 0.02; done\nexec '${join(t.fake.folder, 'gh')}' "$@"\n`,
    );
    await chmod(slow, 0o755);
    t.h.hostCliOptions = {
      ...t.h.hostCliOptions,
      commands: { github: slow },
      timeoutMs: 10_000,
    };
    const pending = answer(12, { answer: 'Blue' });
    await t.whenExists(started);
    const build = await t.post('/api/jobs', { project: 'shop', issue: 12 });
    expect(build.status).toBe(201);
    await writeFile(go, '');
    const buildId = (build.body as { id: number }).id;
    expect(await pending).toEqual({
      status: 409,
      body: {
        error: 'Issue #12 already has a job',
        jobId: buildId,
        commentUrl: COMMENT_URL,
      },
    });
    expect((await t.jobs()).map((row) => row.kind)).toEqual(['build']);
  });
});
