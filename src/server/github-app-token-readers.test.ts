import { eq } from 'drizzle-orm';
import { beforeEach, describe, expect, it } from 'vitest';
import { defaultGitHostToken, project } from '../db/schema.ts';
import { SHOP, answerOf, answersTest, githubAccepts } from '../test/answers.ts';
import {
  type FakeGithubApi,
  accessTokenAnswer,
  fakeGithubApi,
  installationAnswer,
  storeApp,
} from '../test/github-app.ts';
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
const KEY_BYTES = Buffer.from(KEY, 'base64');
const LOOKUP = '/repos/owner/shop/installation';
const MINT = '/app/installations/31/access_tokens';
let api: FakeGithubApi;

beforeEach(async () => {
  api = fakeGithubApi();
  t.h.githubApi = api.transport;
  await t.h.db
    .update(project)
    .set({ tokenCiphertext: null })
    .where(eq(project.slug, 'shop'));
  await storeApp(t.h.db, { key: KEY_BYTES });
});

async function tokensUsed(): Promise<(string | undefined)[]> {
  return (await t.fake.calls()).map((call) => call.env['GH_TOKEN']);
}

function installed(): void {
  api.answer('GET', LOOKUP, installationAnswer(31));
  api.answer(
    'POST',
    MINT,
    accessTokenAnswer('ghs_app', '2026-03-12T11:00:00Z'),
  );
}

describe('answers, merges and change requests with the GitHub App', () => {
  it("answers a spec question with the app's installation token", async () => {
    installed();
    await t.waiting(SHOP, 12);
    await githubAccepts(t.fake);

    expect((await answer(12, { answer: 'Blue' })).status).toBe(201);
    const calls = await t.fake.calls();
    expect(calls.length).toBeGreaterThan(0);
    expect(new Set(calls.map((call) => call.env['GH_TOKEN']))).toEqual(
      new Set(['ghs_app']),
    );
    expect(
      new Set(calls.map((call) => call.env['GH_ENTERPRISE_TOKEN'])),
    ).toEqual(new Set(['ghs_app']));
  });

  it('merges a pull request and asks for changes with the installation token', async () => {
    installed();
    await githubMergeReady(t);
    expect(await merge(12, { headSha: SHA })).toEqual({
      status: 200,
      body: { merged: true },
    });
    await t.issue(SHOP, 13);
    await stored(t, SHOP, 41, { closes: [13] });
    await t.fake.answer(`${SHOP_REPO}/issues/41/comments`, {
      status: 200,
      body: {
        id: 501,
        html_url: 'https://github.com/owner/shop/pull/41#issuecomment-501',
      },
    });
    expect((await changes(13, { comment: 'Rename it.' })).status).toBe(201);
    expect(new Set(await tokensUsed())).toEqual(new Set(['ghs_app']));
  });

  it('uses the default token when the app is not installed on the repository', async () => {
    api.answer('GET', LOOKUP, { status: 404, body: {} });
    await t.h.db.insert(defaultGitHostToken).values({
      host: 'github.com',
      tokenCiphertext: encryptSecret(
        KEY_BYTES,
        { kind: 'default', host: 'github.com' },
        'ghp_default',
      ),
    });
    await t.waiting(SHOP, 12);
    await githubAccepts(t.fake);
    expect((await answer(12, { answer: 'Blue' })).status).toBe(201);
    expect(new Set(await tokensUsed())).toEqual(new Set(['ghp_default']));
  });

  it('says the project has no token when the app is not installed and there is no default token', async () => {
    api.answer('GET', LOOKUP, { status: 404, body: {} });
    await t.waiting(SHOP, 12);
    expect(await answer(12, { answer: 'Blue' })).toEqual({
      status: 409,
      body: { error: 'No git host token for Shop' },
    });
  });

  it('answers the failure of the app, without falling through to the default token', async () => {
    api.answer('GET', LOOKUP, { status: 403, body: {} });
    await t.h.db.insert(defaultGitHostToken).values({
      host: 'github.com',
      tokenCiphertext: encryptSecret(
        KEY_BYTES,
        { kind: 'default', host: 'github.com' },
        'ghp_default',
      ),
    });
    await t.waiting(SHOP, 12);
    const refused = { error: 'GitHub App cannot read this repository' };
    expect(await answer(12, { answer: 'Blue' })).toEqual({
      status: 409,
      body: refused,
    });
    await stored(t, SHOP, 40, { closes: [12] });
    expect((await merge(12, { headSha: SHA })).body).toEqual(refused);
    expect(await t.fake.calls()).toEqual([]);
  });
});
