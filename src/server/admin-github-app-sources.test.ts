import { eq } from 'drizzle-orm';
import { beforeEach, describe, expect, it } from 'vitest';
import {
  defaultGitHostToken,
  githubAppRepository,
  project,
} from '../db/schema.ts';
import { collectionStatus } from '../git-host/query.ts';
import { hasEffectiveToken } from '../team/effective-token.ts';
import { get } from '../test/auth-app.ts';
import {
  type FakeGithubApi,
  fakeGithubApi,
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
const KEY_BYTES = Buffer.from(KEY, 'base64');
const HUB = 'github.com/owner/shop';
const BLOG = 'github.com/owner/blog';
const DOCS = 'github.com/owner/docs';
const LAB = 'gitlab.com/group/shop';
let api: FakeGithubApi;

beforeEach(() => {
  api = fakeGithubApi();
  t.h.githubApi = api.transport;
});

interface Listed {
  githubApp: boolean;
  projects: { remote: string; tokenSource: unknown }[];
}

async function listed(cookie: string): Promise<Listed> {
  const response = await get(t.h.app(), '/api/admin/projects', cookie);
  expect(response.status).toBe(200);
  return (await response.json()) as Listed;
}

async function sources(cookie: string) {
  const body = await listed(cookie);
  return {
    githubApp: body.githubApp,
    sources: Object.fromEntries(
      body.projects.map((found) => [found.remote, found.tokenSource]),
    ),
  };
}

async function counted(cookie: string): Promise<number[]> {
  const response = await get(t.h.app(), '/api/admin/git-host-tokens', cookie);
  const body = (await response.json()) as { tokens: { projects: number }[] };
  return body.tokens.map((token) => token.projects);
}

async function hasToken(): Promise<Record<string, boolean>> {
  const rows = await t.h.db
    .select({ remote: project.remote, hasToken: hasEffectiveToken })
    .from(project);
  return Object.fromEntries(rows.map((row) => [row.remote, row.hasToken]));
}

async function installed(remote: string, installationId: number | null) {
  await t.h.db
    .insert(githubAppRepository)
    .values({ remote, installationId, checkedAt: t.h.clock });
}

async function setUp(cookie: string): Promise<void> {
  await addProject(t, cookie, `https://${HUB}.git`);
  const blog = await addProject(t, cookie, `https://${BLOG}.git`);
  await addProject(t, cookie, `https://${DOCS}.git`);
  await addProject(t, cookie, `https://${LAB}`);
  await t.h.db
    .update(project)
    .set({ tokenCiphertext: null })
    .where(eq(project.remote, HUB));
  await t.h.db
    .update(project)
    .set({ tokenCiphertext: 'v1:own:token:here' })
    .where(eq(project.id, blog));
  await installed(HUB, 5);
  await installed(BLOG, 5);
  await installed(DOCS, null);
  await installed(LAB, 5);
}

describe('the readers of the effective token with a GitHub App', () => {
  it('give tokenSource app only to installed github.com projects without their own token, while an app is stored', async () => {
    const cookie = await manager(t);
    await setUp(cookie);
    const before = {
      [HUB]: null,
      [BLOG]: 'project',
      [DOCS]: null,
      [LAB]: null,
    };
    expect(await sources(cookie)).toEqual({
      githubApp: false,
      sources: before,
    });

    await storeApp(t.h.db, { key: KEY_BYTES });
    expect(await sources(cookie)).toEqual({
      githubApp: true,
      sources: { ...before, [HUB]: 'app' },
    });
    expect(api.calls).toEqual([]);

    await send(t, 'DELETE', '/api/admin/github-app', { cookie });
    expect(await sources(cookie)).toEqual({
      githubApp: false,
      sources: before,
    });
  });

  it('count in the default token only the projects the app does not cover', async () => {
    const cookie = await manager(t);
    await setUp(cookie);
    await t.h.db.insert(defaultGitHostToken).values([
      { host: 'github.com', tokenCiphertext: 'v1:default' },
      { host: 'gitlab.com', tokenCiphertext: 'v1:default' },
    ]);
    expect(await counted(cookie)).toEqual([2, 1]);
    await storeApp(t.h.db, { key: KEY_BYTES });
    expect(await counted(cookie)).toEqual([1, 1]);
    expect((await sources(cookie)).sources).toMatchObject({
      [HUB]: 'app',
      [DOCS]: 'default',
    });
  });

  it('give an effective token to the dispatch and the banner through the installed rows', async () => {
    const cookie = await manager(t);
    await setUp(cookie);
    expect(await hasToken()).toEqual({
      [HUB]: false,
      [BLOG]: true,
      [DOCS]: false,
      [LAB]: false,
    });
    await storeApp(t.h.db, { key: KEY_BYTES });
    expect(await hasToken()).toEqual({
      [HUB]: true,
      [BLOG]: true,
      [DOCS]: false,
      [LAB]: false,
    });
    const status = await collectionStatus(t.h.db, { manager: true });
    expect(status.missingTokens.map((missing) => missing.project)).toEqual([
      'docs',
      'shop-2',
    ]);
  });
});
