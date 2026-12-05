import { chmod, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { SHOP, answersTest } from '../test/answers.ts';
import { SHOP_REPO, pullRequestCalls, stored } from '../test/pull-requests.ts';

const t = answersTest();
const { changes } = pullRequestCalls(t);

const GITHUB_COMMENTS = `${SHOP_REPO}/issues/40/comments`;
const GITHUB_COMMENT_URL =
  'https://github.com/owner/shop/pull/40#issuecomment-501';

async function shopReady() {
  await t.issue(SHOP, 12);
  await stored(t, SHOP, 40);
  await t.fake.answer(GITHUB_COMMENTS, {
    status: 200,
    body: { id: 501, html_url: GITHUB_COMMENT_URL },
  });
}

describe('POST /api/features/<n>/changes races', () => {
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
    const go = join(t.fake.folder, 'go');
    await writeFile(
      slow,
      [
        '#!/bin/sh',
        `if [ ! -e '${started}' ]; then`,
        `  touch '${started}'`,
        `  while [ ! -e '${go}' ]; do sleep 0.01; done`,
        'fi',
        `exec '${join(t.fake.folder, 'gh')}' "$@"`,
        '',
      ].join('\n'),
    );
    // real-time-ok: a slow host command keeps the race window open; the other request must arrive during it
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
    await writeFile(go, '');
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
