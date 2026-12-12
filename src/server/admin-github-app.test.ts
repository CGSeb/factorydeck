import { eq } from 'drizzle-orm';
import { beforeEach, describe, expect, it } from 'vitest';
import { account } from '../db/schema.ts';
import { get, signedIn } from '../test/auth-app.ts';
import {
  type FakeGithubApi,
  fakeGithubApi,
  storeApp,
} from '../test/github-app.ts';
import {
  KEY,
  type TokenHarness,
  manager,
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

function installation(id: number, login: string, type = 'Organization') {
  return {
    id,
    account: { login, type },
    target_type: type,
    repository_selection: id % 2 === 0 ? 'all' : 'selected',
    html_url: `https://github.com/organizations/${login}/settings/installations/${String(id)}`,
  };
}

function listed(id: number, login: string, type = 'Organization') {
  return {
    id,
    account: login,
    accountType: type,
    repositorySelection: id % 2 === 0 ? 'all' : 'selected',
    settingsUrl: `https://github.com/organizations/${login}/settings/installations/${String(id)}`,
  };
}

async function read(cookie: string): Promise<[number, unknown]> {
  const response = await get(t.h.app(), PATH, cookie);
  return [response.status, await response.json()];
}

async function appOf(cookie: string): Promise<Record<string, unknown>> {
  const [status, body] = await read(cookie);
  expect(status).toBe(200);
  return (body as { app: Record<string, unknown> }).app;
}

async function adaId(): Promise<number> {
  const [row] = await t.h.db
    .select({ id: account.id })
    .from(account)
    .where(eq(account.email, 'ada@example.test'));
  return row?.id ?? 0;
}

describe('GET /api/admin/github-app', () => {
  it('answers no app without calling GitHub', async () => {
    const cookie = await manager(t);
    expect(await read(cookie)).toEqual([
      200,
      { status: 'ok', refreshSeconds: 10, secretKey: true, app: null },
    ]);
    t.h.secretKey = undefined;
    expect((await read(cookie))[1]).toMatchObject({ secretKey: false });
    expect(api.calls).toEqual([]);
  });

  it('answers the stored app with its installations, sorted by account', async () => {
    const cookie = await manager(t);
    await storeApp(t.h.db, { key: KEY_BYTES, createdBy: await adaId() });
    api.answer('GET', `${INSTALLATIONS}1`, {
      status: 200,
      body: [
        installation(2, 'zeta-org'),
        installation(3, 'Alpha-Org'),
        installation(4, 'someone', 'User'),
        {
          ...installation(5, 'beta-ent', 'Enterprise'),
          account: { id: 9, slug: 'beta-ent', name: 'Beta Enterprise' },
        },
        { ...installation(6, 'gone'), account: null },
      ],
    });
    expect(await read(cookie)).toEqual([
      200,
      {
        status: 'ok',
        refreshSeconds: 10,
        secretKey: true,
        app: {
          appId: 4242,
          slug: 'factorydeck-deck-test-abcd',
          name: 'FactoryDeck deck.test abcd',
          owner: { login: 'example-org', type: 'Organization' },
          htmlUrl: 'https://github.com/apps/factorydeck-deck-test-abcd',
          installUrl:
            'https://github.com/apps/factorydeck-deck-test-abcd/installations/new',
          createdAt: '2026-03-12T09:00:00.000Z',
          createdBy: { name: 'Ada' },
          installations: [
            listed(3, 'Alpha-Org'),
            listed(5, 'beta-ent', 'Enterprise'),
            listed(4, 'someone', 'User'),
            listed(2, 'zeta-org'),
            { ...listed(6, 'gone'), account: null },
          ],
          installationsError: null,
        },
      },
    ]);
    expect(api.calls[0]?.authorization).toMatch(/^Bearer /);
  });

  it('reads every page of installations', async () => {
    const cookie = await manager(t);
    await storeApp(t.h.db, { key: KEY_BYTES });
    const first = Array.from({ length: 100 }, (_, i) =>
      installation(i + 1, `org-${String(i + 1).padStart(3, '0')}`),
    );
    api.answer('GET', `${INSTALLATIONS}1`, { status: 200, body: first });
    api.answer('GET', `${INSTALLATIONS}2`, {
      status: 200,
      body: [installation(101, 'org-101')],
    });
    const app = await appOf(cookie);
    expect(app['installations']).toHaveLength(101);
    expect(api.calls.map(({ path }) => path)).toEqual([
      `${INSTALLATIONS}1`,
      `${INSTALLATIONS}2`,
    ]);
  });

  it('answers createdBy null once its account is deleted', async () => {
    const cookie = await manager(t);
    const bea = await t.h.addAccount('bea@example.test', { role: 'manager' });
    await storeApp(t.h.db, { key: KEY_BYTES, createdBy: bea });
    await t.h.db.delete(account).where(eq(account.id, bea));
    api.answer('GET', `${INSTALLATIONS}1`, { status: 200, body: [] });
    expect(await appOf(cookie)).toMatchObject({
      createdBy: null,
      installations: [],
    });
  });

  it('keeps the installations 60 seconds', async () => {
    const cookie = await manager(t);
    await storeApp(t.h.db, { key: KEY_BYTES });
    api.answer(
      'GET',
      `${INSTALLATIONS}1`,
      { status: 200, body: [installation(1, 'one')] },
      { status: 200, body: [installation(2, 'two')] },
    );
    expect((await appOf(cookie))['installations']).toEqual([listed(1, 'one')]);
    t.h.clock = new Date(t.h.clock.getTime() + 59_999);
    expect((await appOf(cookie))['installations']).toEqual([listed(1, 'one')]);
    expect(api.calls).toHaveLength(1);
    t.h.clock = new Date(t.h.clock.getTime() + 1);
    expect((await appOf(cookie))['installations']).toEqual([listed(2, 'two')]);
    expect(api.calls).toHaveLength(2);
  });

  it.each([
    [
      { status: 401, body: {} },
      "GitHub refused the app's credentials: connect it again",
    ],
    [{ status: 403, body: {} }, 'Could not reach github.com'],
    [{ status: 500, body: {} }, 'Could not reach github.com'],
    [
      { status: 200, body: { installations: [] } },
      'Could not reach github.com',
    ],
    [new Error('timeout'), 'Could not reach github.com'],
  ])('answers installationsError on %j', async (answer, error) => {
    const cookie = await manager(t);
    await storeApp(t.h.db, { key: KEY_BYTES });
    api.answer('GET', `${INSTALLATIONS}1`, answer);
    expect(await appOf(cookie)).toMatchObject({
      installations: null,
      installationsError: error,
    });
  });

  it('answers installationsError when the private key cannot be decrypted', async () => {
    const cookie = await manager(t);
    await storeApp(t.h.db, { key: Buffer.alloc(32, 1) });
    expect(await appOf(cookie)).toMatchObject({
      installations: null,
      installationsError:
        "The app's private key cannot be decrypted: connect it again",
    });
    expect(api.calls).toEqual([]);
  });

  it('names the missing secret key in installationsError, without calling GitHub', async () => {
    const cookie = await manager(t);
    await storeApp(t.h.db, { key: KEY_BYTES });
    t.h.secretKey = undefined;
    expect(await appOf(cookie)).toMatchObject({
      installations: null,
      installationsError: 'No secret key: set FACTORYDECK_SECRET_KEY',
    });
    expect(api.calls).toEqual([]);
  });

  it('leaves out an installation in an unexpected shape', async () => {
    const cookie = await manager(t);
    await storeApp(t.h.db, { key: KEY_BYTES });
    api.answer('GET', `${INSTALLATIONS}1`, {
      status: 200,
      body: [{ id: 1 }, installation(2, 'two'), 'odd'],
    });
    expect(await appOf(cookie)).toMatchObject({
      installations: [listed(2, 'two')],
      installationsError: null,
    });
  });

  it('reads the installations again on the next request after a failed read', async () => {
    const cookie = await manager(t);
    await storeApp(t.h.db, { key: KEY_BYTES });
    api.answer(
      'GET',
      `${INSTALLATIONS}1`,
      { status: 401, body: {} },
      { status: 200, body: [installation(1, 'one')] },
    );
    expect(await appOf(cookie)).toMatchObject({ installations: null });
    expect(await appOf(cookie)).toMatchObject({
      installations: [listed(1, 'one')],
      installationsError: null,
    });
    expect(api.calls).toHaveLength(2);
  });

  it('answers 403 to a dev and 503 while the database is unreachable', async () => {
    await manager(t);
    await t.h.addAccount('dev@example.test', { role: 'dev' });
    const dev = await signedIn(t.h.app(), 'dev@example.test');
    expect(await read(dev)).toEqual([403, { error: 'Managers only' }]);
    const cookie = await signedIn(t.h.app(), 'ada@example.test');
    let checks = 0;
    t.h.databaseUp = () => (checks += 1) === 1;
    expect(await read(cookie)).toEqual([
      503,
      { status: 'unreachable', refreshSeconds: 10 },
    ]);
  });
});
