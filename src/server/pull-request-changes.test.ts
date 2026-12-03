import { chmod, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { eq, sql } from 'drizzle-orm';
import { describe, expect, it } from 'vitest';
import { job, project } from '../db/schema.ts';
import { BARE, LAB, SHOP, answersTest } from '../test/answers.ts';
import { START } from '../test/auth-app.ts';
import {
  LAB_PROJECT,
  SHOP_REPO,
  pullRequestCalls,
  stored,
} from '../test/pull-requests.ts';

const t = answersTest();
const { changes } = pullRequestCalls(t);

const GITHUB_COMMENTS = `${SHOP_REPO}/issues/40/comments`;
const GITHUB_COMMENT_URL =
  'https://github.com/owner/shop/pull/40#issuecomment-501';
const GITLAB_NOTES = `${LAB_PROJECT}/merge_requests/7/notes`;

async function shopReady() {
  await t.issue(SHOP, 12);
  await stored(t, SHOP, 40);
  await t.fake.answer(GITHUB_COMMENTS, {
    status: 200,
    body: { id: 501, html_url: GITHUB_COMMENT_URL },
  });
}

describe('POST /api/features/<n>/changes', () => {
  it('posts the signed comment on the GitHub pull request and queues a changes job', async () => {
    await t.h.db
      .update(project)
      .set({ runnerLabels: ['gpu'] })
      .where(eq(project.slug, 'shop'));
    await shopReady();
    const sent = await changes(12, {
      comment: '  Rename the button.\u0000\n',
      extra: true,
    });
    expect(sent).toEqual({
      status: 201,
      body: {
        id: expect.any(Number) as number,
        project: 'shop',
        projectName: 'Shop',
        issue: { number: 12, title: 'Issue 12' },
        issueKind: 'feature',
        agent: 'codex',
        kind: 'changes',
        runsOn: ['gpu'],
        auto: false,
        commentUrl: GITHUB_COMMENT_URL,
        pullRequest: 40,
        state: 'queued',
        createdBy: { id: t.ada.id, name: 'Ada' },
        createdAt: START.toISOString(),
        queuedAt: START.toISOString(),
        startedAt: null,
        finishedAt: null,
        runner: null,
        result: null,
        failure: null,
        cancelRequested: false,
        waitingFor: { agent: 'codex', labels: [] },
        lastAction: null,
      },
    });
    const calls = await t.fake.calls();
    expect(calls.map((call) => call.args)).toEqual([
      [
        'api',
        '--hostname',
        'github.com',
        '--method',
        'POST',
        '--raw-field',
        'body=Rename the button.\n\n— Ada on FactoryDeck',
        GITHUB_COMMENTS,
      ],
    ]);
    expect(calls[0]?.env['GH_TOKEN']).toBe('ghp_shop');
    const [row] = await t.jobs();
    expect(row).toMatchObject({
      kind: 'changes',
      pullRequest: 40,
      commentUrl: GITHUB_COMMENT_URL,
      createdBy: t.ada.id,
      auto: false,
      runsOn: ['gpu'],
      agent: 'codex',
    });
  });

  it('posts a note on the GitLab merge request with its URL', async () => {
    await t.issue(LAB, 12);
    await stored(t, LAB, 7);
    await t.fake.answer(GITLAB_NOTES, { status: 200, body: { id: 99 } });
    const sent = await changes(
      12,
      { comment: 'Shorter, please' },
      'lab',
      t.bob.cookie,
    );
    expect(sent).toMatchObject({
      status: 201,
      body: {
        kind: 'changes',
        pullRequest: 7,
        agent: 'claude-code',
        commentUrl:
          'https://git.example.test/group/lab/-/merge_requests/7#note_99',
        createdBy: { id: t.bob.id, name: 'Bob' },
      },
    });
    expect(await t.hostCalls()).toEqual([
      [
        'api',
        '--hostname',
        'git.example.test',
        '--method',
        'POST',
        '--raw-field',
        'body=Shorter, please\n\n— Bob on FactoryDeck',
        GITLAB_NOTES,
      ],
    ]);
  });

  it('refuses in order before calling the git host', async () => {
    await t.issue(SHOP, 12);
    await t.issue(SHOP, 13);
    await t.issue(SHOP, 14);
    await t.issue(BARE, 1);
    await stored(t, SHOP, 41, { closes: [13] });
    await stored(t, SHOP, 42, { closes: [12], state: 'closed' });
    await stored(t, BARE, 3, { closes: [1] });
    await stored(t, SHOP, 43, { closes: [14] });
    const queued = await t.addJob(t.ids.shop, 13, 'queued');
    const running = await t.addJob(t.ids.shop, 14, 'running');
    const long = 'x'.repeat(20_001);
    const cases: [number | string, string, unknown, unknown, number][] = [
      [12, 'shop', {}, { error: 'Comment is required', field: 'comment' }, 400],
      [
        12,
        'shop',
        { comment: 3 },
        { error: 'Comment is required', field: 'comment' },
        400,
      ],
      [
        12,
        'shop',
        { comment: ' \n ' },
        { error: 'Comment is required', field: 'comment' },
        400,
      ],
      [
        12,
        'shop',
        { comment: long },
        { error: 'Comment must be at most 20000 characters', field: 'comment' },
        400,
      ],
      [12, 'nope', { comment: 'Fix' }, { error: 'Project not found' }, 404],
      ['abc', 'shop', { comment: 'Fix' }, { error: 'Issue not found' }, 404],
      [99, 'shop', { comment: 'Fix' }, { error: 'Issue not found' }, 404],
      [
        12,
        'shop',
        { comment: 'Fix' },
        { error: 'No open pull request for issue #12' },
        404,
      ],
      [
        13,
        'shop',
        { comment: 'Fix' },
        { error: 'Issue #13 already has a job', jobId: queued },
        409,
      ],
      [
        14,
        'shop',
        { comment: 'Fix' },
        { error: 'Issue #14 already has a job', jobId: running },
        409,
      ],
      [
        1,
        'bare',
        { comment: 'Fix' },
        { error: 'No git host token for Bare' },
        409,
      ],
    ];
    for (const [issue, slug, body, expected, status] of cases) {
      expect(await changes(issue, body, slug)).toEqual({
        status,
        body: expected,
      });
    }
    expect(await t.fake.calls()).toEqual([]);
    expect(await t.jobs()).toHaveLength(2);
  });

  it('accepts a comment of exactly 20000 characters', async () => {
    await shopReady();
    const sent = await changes(12, { comment: 'é'.repeat(20_000) });
    expect(sent.status).toBe(201);
  });

  it('queues nothing when the comment is refused', async () => {
    await shopReady();
    await t.fake.answer(GITHUB_COMMENTS, {
      stderr: 'gh: Validation Failed (HTTP 422)',
    });
    expect(await changes(12, { comment: 'Fix' })).toEqual({
      status: 502,
      body: { error: 'gh: Validation Failed (HTTP 422)' },
    });
    await t.fake.answer(GITHUB_COMMENTS, { status: 401 });
    expect(await changes(12, { comment: 'Fix' })).toEqual({
      status: 502,
      body: { error: 'Bad token' },
    });
    expect(await t.jobs()).toEqual([]);
  });

  it('answers 503 with the comment URL when the database fails after the comment', async () => {
    await shopReady();
    await t.h.db.execute(sql`
      create function refuse_changes_job() returns trigger
      language plpgsql as $$
      begin
        raise exception 'database went away';
      end $$`);
    await t.h.db.execute(sql`
      create trigger refuse_changes_job before insert on ${job}
      for each row execute function refuse_changes_job()`);
    let checks = 0;
    t.h.databaseUp = () => {
      checks += 1;
      return checks <= 2;
    };
    expect(await changes(12, { comment: 'Fix' })).toEqual({
      status: 503,
      body: { error: 'Database unavailable', commentUrl: GITHUB_COMMENT_URL },
    });
  });

  it('posts once of two changes requests sent at once', async () => {
    await shopReady();
    const [first, second] = await Promise.all([
      changes(12, { comment: 'Fix A' }),
      changes(12, { comment: 'Fix B' }, 'shop', t.bob.cookie),
    ]);
    const sent = [first, second].sort((a, b) => a.status - b.status);
    const created = sent[0]?.body as { id: number };
    expect(sent).toEqual([
      {
        status: 201,
        body: expect.objectContaining({ kind: 'changes' }) as unknown,
      },
      {
        status: 409,
        body: { error: 'Issue #12 already has a job', jobId: created.id },
      },
    ]);
    expect(await t.hostCalls()).toHaveLength(1);
    expect(await t.jobs()).toHaveLength(1);
  });

  it('answers 409 with the comment URL when a build was queued meanwhile', async () => {
    await shopReady();
    const slow = join(t.fake.folder, 'slow-gh');
    const started = join(t.fake.folder, 'started');
    await writeFile(
      slow,
      `#!/bin/sh\ntouch '${started}'\nsleep 1\nexec '${join(t.fake.folder, 'gh')}' "$@"\n`,
    );
    await chmod(slow, 0o755);
    t.h.hostCliOptions = {
      ...t.h.hostCliOptions,
      commands: { github: slow },
      timeoutMs: 10_000,
    };
    const pending = changes(12, { comment: 'Fix' });
    await t.whenExists(started);
    const build = await t.post('/api/jobs', { project: 'shop', issue: 12 });
    expect(build.status).toBe(201);
    const buildId = (build.body as { id: number }).id;
    expect(await pending).toEqual({
      status: 409,
      body: {
        error: 'Issue #12 already has a job',
        jobId: buildId,
        commentUrl: GITHUB_COMMENT_URL,
      },
    });
  });
});
