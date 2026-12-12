import { eq } from 'drizzle-orm';
import { beforeEach, describe, expect, it } from 'vitest';
import {
  githubApp,
  githubAppRepository,
  gitHostProject,
  project,
} from '../db/schema.ts';
import { get, signedIn } from '../test/auth-app.ts';
import {
  type FakeGithubApi,
  accessTokenAnswer,
  fakeGithubApi,
  installationAnswer,
  storeApp,
} from '../test/github-app.ts';
import {
  KEY,
  type TokenHarness,
  addProject,
  manager,
  send,
  useTokenHarness,
} from '../test/git-host-token.ts';

const t: TokenHarness = useTokenHarness();
const PATH = '/api/admin/github-app';
const KEY_BYTES = Buffer.from(KEY, 'base64');
const INSTALLATIONS = '/app/installations?per_page=100&page=';
let api: FakeGithubApi;

beforeEach(() => {
  api = fakeGithubApi();
  t.h.githubApi = api.transport;
});

async function appOf(cookie: string): Promise<unknown> {
  const response = await get(t.h.app(), PATH, cookie);
  expect(response.status).toBe(200);
  return ((await response.json()) as { app: unknown }).app;
}

describe('DELETE /api/admin/github-app', () => {
  it('answers 204 without an app, adding the row, without the secret key', async () => {
    const cookie = await manager(t);
    t.h.secretKey = undefined;
    const response = await send(t, 'DELETE', PATH, { cookie });
    expect(response.status).toBe(204);
    expect(await t.h.db.select().from(githubApp)).toEqual([
      {
        host: 'github.com',
        appId: null,
        slug: null,
        name: null,
        ownerLogin: null,
        ownerType: null,
        htmlUrl: null,
        clientId: null,
        privateKeyCiphertext: null,
        clientSecretCiphertext: null,
        createdAt: null,
        createdBy: null,
        removals: 1,
      },
    ]);
  });

  it('empties the app, its repositories, and the failures of github.com projects without their own token', async () => {
    const cookie = await manager(t);
    const hub = await addProject(t, cookie, 'https://github.com/owner/shop');
    const owned = await addProject(t, cookie, 'https://github.com/owner/blog');
    await t.h.db
      .update(project)
      .set({ tokenCiphertext: 'v1:own:token:here' })
      .where(eq(project.id, owned));
    await addProject(t, cookie, 'https://gitlab.com/group/shop');
    await t.h.db.insert(gitHostProject).values(
      [
        'github.com/owner/shop',
        'github.com/owner/blog',
        'gitlab.com/group/shop',
      ].map((remote) => ({
        remote,
        error: 'Bad token',
        errorGitHost: 'github' as const,
      })),
    );
    await storeApp(t.h.db, { key: KEY_BYTES, removals: 4 });
    await t.h.db.insert(githubAppRepository).values({
      remote: 'github.com/owner/shop',
      installationId: 9,
      checkedAt: t.h.clock,
    });

    expect((await send(t, 'DELETE', PATH, { cookie })).status).toBe(204);

    const [row] = await t.h.db.select().from(githubApp);
    expect(row).toMatchObject({ appId: null, removals: 5 });
    expect(await t.h.db.select().from(githubAppRepository)).toEqual([]);
    const errors = await t.h.db
      .select({ remote: gitHostProject.remote, error: gitHostProject.error })
      .from(gitHostProject)
      .orderBy(gitHostProject.remote);
    expect(errors).toEqual([
      { remote: 'github.com/owner/blog', error: 'Bad token' },
      { remote: 'github.com/owner/shop', error: null },
      { remote: 'gitlab.com/group/shop', error: 'Bad token' },
    ]);
    expect(hub).toBeGreaterThan(0);
    expect(await appOf(cookie)).toBeNull();
  });

  it('forgets the cached tokens and installations', async () => {
    const cookie = await manager(t);
    await storeApp(t.h.db, { key: KEY_BYTES });
    api.answer('GET', `${INSTALLATIONS}1`, { status: 200, body: [] });
    api.answer('GET', '/repos/owner/shop/installation', installationAnswer(9));
    api.answer(
      'POST',
      '/app/installations/9/access_tokens',
      accessTokenAnswer('ghs_old', '2026-03-12T11:00:00Z'),
      accessTokenAnswer('ghs_new', '2026-03-12T11:00:00Z'),
    );
    const tokens = t.h.githubApp();
    await appOf(cookie);
    expect(await tokens.token(t.h.db, 'github.com/owner/shop')).toEqual({
      status: 'ok',
      token: 'ghs_old',
    });

    await send(t, 'DELETE', PATH, { cookie });
    expect(await tokens.token(t.h.db, 'github.com/owner/shop')).toEqual({
      status: 'not-installed',
    });
    await storeApp(t.h.db, { key: KEY_BYTES, removals: 1 });
    expect(await tokens.token(t.h.db, 'github.com/owner/shop')).toEqual({
      status: 'ok',
      token: 'ghs_new',
    });
    await appOf(cookie);
    expect(
      api.calls.filter(({ path }) => path.startsWith(INSTALLATIONS)),
    ).toHaveLength(2);
  });

  it('answers 403 to a dev and 503 while the database is unreachable', async () => {
    await manager(t);
    await t.h.addAccount('dev@example.test', { role: 'dev' });
    const dev = await signedIn(t.h.app(), 'dev@example.test');
    expect((await send(t, 'DELETE', PATH, { cookie: dev })).status).toBe(403);
    const cookie = await signedIn(t.h.app(), 'ada@example.test');
    let checks = 0;
    t.h.databaseUp = () => (checks += 1) === 1;
    expect((await send(t, 'DELETE', PATH, { cookie })).status).toBe(503);
    t.h.databaseUp = () => true;
    expect(await t.h.db.select().from(githubApp)).toEqual([]);
  });
});
