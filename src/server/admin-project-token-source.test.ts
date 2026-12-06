import { eq } from 'drizzle-orm';
import { describe, expect, it } from 'vitest';
import { defaultGitHostToken, project } from '../db/schema.ts';
import { get } from '../test/auth-app.ts';
import {
  type TokenHarness,
  addProject,
  goodGitHub,
  manager,
  putToken,
  send,
  useTokenHarness,
} from '../test/git-host-token.ts';

const t: TokenHarness = useTokenHarness();

const HUB = 'github.com/owner/shop';
const BLOG = 'github.com/owner/blog';
const LAB = 'gitlab.com/group/shop';
const OTHER = 'git.example.test/group/shop';

interface Listed {
  projects: { remote: string; tokenSet: boolean; tokenSource: unknown }[];
  defaultTokens: unknown;
}

async function listed(cookie: string): Promise<Listed> {
  const response = await get(t.h.app(), '/api/admin/projects', cookie);
  expect(response.status).toBe(200);
  return (await response.json()) as Listed;
}

async function sources(cookie: string) {
  const body = await listed(cookie);
  return {
    sources: Object.fromEntries(
      body.projects.map((found) => [found.remote, found.tokenSource]),
    ),
    defaultTokens: body.defaultTokens,
  };
}

async function counted(cookie: string): Promise<number[]> {
  const response = await get(t.h.app(), '/api/admin/git-host-tokens', cookie);
  const body = (await response.json()) as { tokens: { projects: number }[] };
  return body.tokens.map((token) => token.projects);
}

async function putDefault(cookie: string, host: string): Promise<void> {
  await t.fake.answer('user', { status: 200, body: { login: 'someone' } });
  const response = await send(t, 'PUT', `/api/admin/git-host-tokens/${host}`, {
    cookie,
    body: { token: 'default-token' },
  });
  expect(response.status).toBe(200);
}

async function addAll(cookie: string): Promise<{ hub: number; blog: number }> {
  const hub = await addProject(t, cookie, 'https://github.com/owner/shop.git');
  const blog = await addProject(t, cookie, 'git@github.com:owner/blog.git');
  await addProject(t, cookie, 'https://gitlab.com/group/shop');
  await addProject(t, cookie, 'git@git.example.test:group/shop.git');
  return { hub, blog };
}

describe('tokenSource and defaultTokens of GET /api/admin/projects', () => {
  it('follow the default tokens stored and the projects given their own token', async () => {
    const cookie = await manager(t);
    const { hub } = await addAll(cookie);
    const none = { [HUB]: null, [BLOG]: null, [LAB]: null, [OTHER]: null };
    expect(await sources(cookie)).toEqual({
      sources: none,
      defaultTokens: { 'github.com': false, 'gitlab.com': false },
    });

    await putDefault(cookie, 'github.com');
    expect(await sources(cookie)).toEqual({
      sources: { ...none, [HUB]: 'default', [BLOG]: 'default' },
      defaultTokens: { 'github.com': true, 'gitlab.com': false },
    });
    expect(await counted(cookie)).toEqual([2, 0]);

    await goodGitHub(t);
    expect((await putToken(t, hub, cookie, { token: 'ghp_own' })).status).toBe(
      200,
    );
    expect((await sources(cookie)).sources).toEqual({
      ...none,
      [HUB]: 'project',
      [BLOG]: 'default',
    });
    const own = (await listed(cookie)).projects.find((p) => p.remote === HUB);
    expect(own?.tokenSet).toBe(true);
    expect(await counted(cookie)).toEqual([1, 0]);

    await putDefault(cookie, 'gitlab.com');
    const removal = await send(
      t,
      'DELETE',
      '/api/admin/git-host-tokens/github.com',
      {
        cookie,
      },
    );
    expect(removal.status).toBe(204);
    expect(await sources(cookie)).toEqual({
      sources: { ...none, [HUB]: 'project', [LAB]: 'default' },
      defaultTokens: { 'github.com': false, 'gitlab.com': true },
    });
    expect(await counted(cookie)).toEqual([0, 1]);
  });

  it('follow the stored tokens without the secret key, even ones that cannot be decrypted', async () => {
    const cookie = await manager(t);
    const { blog } = await addAll(cookie);
    await t.h.db
      .insert(defaultGitHostToken)
      .values({ host: 'github.com', tokenCiphertext: 'v1:broken' });
    await t.h.db
      .update(project)
      .set({ tokenCiphertext: 'v1:broken' })
      .where(eq(project.id, blog));
    t.h.secretKey = undefined;

    expect(await sources(cookie)).toEqual({
      sources: {
        [HUB]: 'default',
        [BLOG]: 'project',
        [LAB]: null,
        [OTHER]: null,
      },
      defaultTokens: { 'github.com': true, 'gitlab.com': false },
    });
    expect(await counted(cookie)).toEqual([1, 0]);
  });
});
