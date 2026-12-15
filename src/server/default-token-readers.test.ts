import { eq } from 'drizzle-orm';
import { describe, expect, it } from 'vitest';
import { defaultGitHostToken, project } from '../db/schema.ts';
import {
  BARE,
  LAB,
  SHOP,
  answerOf,
  answersTest,
  githubAccepts,
} from '../test/answers.ts';
import { KEY } from '../test/git-host-token.ts';
import {
  SHA,
  SHOP_REPO,
  githubMergeReady,
  pullRequestCalls,
  stored,
} from '../test/pull-requests.ts';
import { encryptSecret } from '../team/token-cipher.ts';

const t = answersTest();
const answer = answerOf(t);
const { merge, changes } = pullRequestCalls(t);

const DEFAULT_UNREADABLE = {
  error: 'Default token cannot be decrypted: set it again',
};

async function storeDefault(host: string, ciphertext?: string): Promise<void> {
  const tokenCiphertext =
    ciphertext ??
    encryptSecret(
      Buffer.from(KEY, 'base64'),
      { kind: 'default', host: host },
      'ghp_default',
    );
  await t.h.db.insert(defaultGitHostToken).values({ host, tokenCiphertext });
}

async function withoutOwnToken(slug: string): Promise<void> {
  await t.h.db
    .update(project)
    .set({ tokenCiphertext: null })
    .where(eq(project.slug, slug));
}

async function tokensUsed(): Promise<(string | undefined)[]> {
  return (await t.fake.calls()).map((call) => call.env['GH_TOKEN']);
}

describe('answers, merges and change requests with a default token', () => {
  it('answers a spec question with the default token of github.com', async () => {
    await withoutOwnToken('shop');
    await storeDefault('github.com');
    await t.waiting(SHOP, 12);
    await githubAccepts(t.fake);

    expect((await answer(12, { answer: 'Blue' })).status).toBe(201);
    const used = await tokensUsed();
    expect(used.length).toBeGreaterThan(0);
    expect(new Set(used)).toEqual(new Set(['ghp_default']));
  });

  it('keeps the project token over the default token', async () => {
    await storeDefault('github.com');
    await t.waiting(SHOP, 12);
    await githubAccepts(t.fake);

    expect((await answer(12, { answer: 'Blue' })).status).toBe(201);
    expect(new Set(await tokensUsed())).toEqual(new Set(['ghp_shop']));
  });

  it('merges a pull request with the default token', async () => {
    await withoutOwnToken('shop');
    await storeDefault('github.com');
    await githubMergeReady(t);

    expect(await merge(12, { headSha: SHA })).toEqual({
      status: 200,
      body: { merged: true },
    });
    expect(new Set(await tokensUsed())).toEqual(new Set(['ghp_default']));
  });

  it('asks for changes with the default token', async () => {
    await withoutOwnToken('shop');
    await storeDefault('github.com');
    await t.issue(SHOP, 12);
    await stored(t, SHOP, 40);
    await t.fake.answer(`${SHOP_REPO}/issues/40/comments`, {
      status: 200,
      body: {
        id: 501,
        html_url: 'https://github.com/owner/shop/pull/40#issuecomment-501',
      },
    });

    expect((await changes(12, { comment: 'Rename it.' })).status).toBe(201);
    expect(new Set(await tokensUsed())).toEqual(new Set(['ghp_default']));
  });

  it('says the default token cannot be decrypted, and keeps the project message', async () => {
    await storeDefault('github.com', 'v1:broken');
    await t.waiting(BARE, 1);
    await t.issue(BARE, 2);
    await stored(t, BARE, 3, { closes: [2] });

    expect(await t.get('/api/features/1/questions?project=bare')).toEqual({
      status: 409,
      body: DEFAULT_UNREADABLE,
    });
    expect(await answer(1, { answer: 'Blue' }, 'bare')).toEqual({
      status: 409,
      body: DEFAULT_UNREADABLE,
    });
    const merged = await merge(2, { headSha: SHA }, 'bare');
    expect(merged.body).toEqual(DEFAULT_UNREADABLE);
    const changed = await changes(2, { comment: 'Rename it.' }, 'bare');
    expect(changed.body).toEqual(DEFAULT_UNREADABLE);

    await t.waiting(SHOP, 12);
    await t.h.db
      .update(project)
      .set({ tokenCiphertext: 'v1:broken' })
      .where(eq(project.slug, 'shop'));
    expect(await t.get('/api/features/12/questions?project=shop')).toEqual({
      status: 409,
      body: { error: 'Token cannot be decrypted: set it again' },
    });
    expect(await t.fake.calls()).toEqual([]);
  });

  it('never gives a default token to a project on another host', async () => {
    await withoutOwnToken('lab');
    await storeDefault('github.com');
    await storeDefault('gitlab.com');
    await t.waiting(LAB, 5);

    expect(await answer(5, { answer: 'Blue' }, 'lab')).toEqual({
      status: 409,
      body: { error: 'No git host token for Lab' },
    });
    expect(await t.fake.calls()).toEqual([]);
  });
});
