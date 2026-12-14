import { eq } from 'drizzle-orm';
import { beforeEach, describe, expect, it } from 'vitest';
import { account, githubApp, gitHostProject } from '../db/schema.ts';
import { decryptSecret } from '../team/token-cipher.ts';
import { signedIn } from '../test/auth-app.ts';
import {
  APP_PEM,
  type FakeGithubApi,
  fakeGithubApi,
  storeApp,
} from '../test/github-app.ts';
import {
  KEY,
  type TokenHarness,
  manager,
  send,
  useTokenHarness,
} from '../test/git-host-token.ts';

const t: TokenHarness = useTokenHarness();
const KEY_BYTES = Buffer.from(KEY, 'base64');
const CONVERSION = '/app-manifests/the-code/conversions';
let api: FakeGithubApi;

beforeEach(() => {
  api = fakeGithubApi();
  t.h.githubApi = api.transport;
});

const converted = {
  id: 4321,
  slug: 'factorydeck-deck-abcd',
  name: 'FactoryDeck deck abcd',
  owner: { login: 'example-org', type: 'Organization' },
  html_url: 'https://github.com/apps/factorydeck-deck-abcd',
  client_id: 'Iv1.client',
  client_secret: 'client-secret-value',
  pem: APP_PEM,
  webhook_secret: null,
};

async function stateOf(cookie: string): Promise<string> {
  const response = await send(t, 'POST', '/api/admin/github-app/manifest', {
    cookie,
    body: {},
  });
  const { action } = (await response.json()) as { action: string };
  return new URL(action).searchParams.get('state') ?? '';
}

async function callback(
  query: string,
  cookie?: string,
  up = true,
): Promise<string | null> {
  const response = await Promise.resolve(
    t.h.app(up).request(`/api/admin/github-app/callback?${query}`, {
      headers: cookie === undefined ? {} : { cookie },
    }),
  );
  expect(response.status).toBe(303);
  return response.headers.get('location');
}

function result(name: string): string {
  return `/projects?githubApp=${name}#github-app`;
}

async function storedRows() {
  return t.h.db.select().from(githubApp);
}

describe('GET /api/admin/github-app/callback', () => {
  it('stores the converted app and answers created', async () => {
    const cookie = await manager(t);
    const state = await stateOf(cookie);
    api.answer('POST', CONVERSION, { status: 201, body: converted });

    expect(await callback(`code=the-code&state=${state}`, cookie)).toBe(
      result('created'),
    );

    expect(api.calls).toEqual([
      {
        method: 'POST',
        path: CONVERSION,
        authorization: undefined,
        body: undefined,
      },
    ]);
    const [row] = await storedRows();
    const [ada] = await t.h.db
      .select({ id: account.id })
      .from(account)
      .where(eq(account.email, 'ada@example.test'));
    expect(row).toMatchObject({
      host: 'github.com',
      appId: 4321,
      slug: 'factorydeck-deck-abcd',
      name: 'FactoryDeck deck abcd',
      ownerLogin: 'example-org',
      ownerType: 'Organization',
      htmlUrl: 'https://github.com/apps/factorydeck-deck-abcd',
      clientId: 'Iv1.client',
      createdAt: t.h.clock,
      createdBy: ada?.id,
      removals: 0,
    });
    expect(row?.privateKeyCiphertext).not.toContain('PRIVATE KEY');
    expect(
      decryptSecret(
        KEY_BYTES,
        { kind: 'github-app', secret: 'key' },
        row?.privateKeyCiphertext ?? '',
      ),
    ).toBe(APP_PEM);
    expect(
      decryptSecret(
        KEY_BYTES,
        { kind: 'github-app', secret: 'secret' },
        row?.clientSecretCiphertext ?? '',
      ),
    ).toBe('client-secret-value');
    expect(
      decryptSecret(
        KEY_BYTES,
        { kind: 'github-app', secret: 'secret' },
        row?.privateKeyCiphertext ?? '',
      ),
    ).toBeUndefined();
  });

  it('uses a state once, whatever the result', async () => {
    const cookie = await manager(t);
    const state = await stateOf(cookie);
    api.answer('POST', CONVERSION, { status: 422, body: {} });
    expect(await callback(`code=the-code&state=${state}`, cookie)).toBe(
      result('refused'),
    );
    expect(await callback(`code=the-code&state=${state}`, cookie)).toBe(
      result('expired'),
    );
    expect(api.calls).toHaveLength(1);
  });

  it('keeps two states of two tabs valid', async () => {
    const cookie = await manager(t);
    const first = await stateOf(cookie);
    const second = await stateOf(cookie);
    api.answer('POST', CONVERSION, { status: 404, body: {} });
    expect(await callback(`code=the-code&state=${second}`, cookie)).toBe(
      result('refused'),
    );
    expect(await callback(`code=the-code&state=${first}`, cookie)).toBe(
      result('refused'),
    );
  });

  it('answers expired without a session, for an unknown state, or after 60 minutes, calling nothing', async () => {
    const cookie = await manager(t);
    const state = await stateOf(cookie);
    expect(await callback(`code=the-code&state=${state}`)).toBe(
      result('expired'),
    );
    expect(await callback('code=the-code&state=unknown', cookie)).toBe(
      result('expired'),
    );
    expect(await callback('code=the-code', cookie)).toBe(result('expired'));
    const late = await stateOf(cookie);
    t.h.clock = new Date(t.h.clock.getTime() + 60 * 60 * 1000 + 1);
    expect(await callback(`code=the-code&state=${late}`, cookie)).toBe(
      result('expired'),
    );
    expect(api.calls).toEqual([]);
    expect(await storedRows()).toEqual([]);
  });

  it('answers expired for a state made by another account, or an account that is no longer a manager', async () => {
    const cookie = await manager(t);
    await t.h.addAccount('bea@example.test', { role: 'manager' });
    const bea = await signedIn(t.h.app(), 'bea@example.test');
    const state = await stateOf(cookie);
    expect(await callback(`code=the-code&state=${state}`, bea)).toBe(
      result('expired'),
    );
    const demoted = await stateOf(cookie);
    await t.h.db
      .update(account)
      .set({ role: 'dev' })
      .where(eq(account.email, 'ada@example.test'));
    expect(await callback(`code=the-code&state=${demoted}`, cookie)).toBe(
      result('expired'),
    );
    expect(api.calls).toEqual([]);
  });

  it('answers database while the database is unreachable', async () => {
    const cookie = await manager(t);
    const state = await stateOf(cookie);
    expect(await callback(`code=the-code&state=${state}`, cookie, false)).toBe(
      result('database'),
    );
    expect(api.calls).toEqual([]);
  });

  it('answers no-secret-key without the secret key', async () => {
    const cookie = await manager(t);
    const state = await stateOf(cookie);
    t.h.secretKey = undefined;
    expect(await callback(`code=the-code&state=${state}`, cookie)).toBe(
      result('no-secret-key'),
    );
    expect(api.calls).toEqual([]);
  });

  it('answers exists when an app is already stored, without converting', async () => {
    const cookie = await manager(t);
    const state = await stateOf(cookie);
    await storeApp(t.h.db, { key: KEY_BYTES });
    expect(await callback(`code=the-code&state=${state}`, cookie)).toBe(
      result('exists'),
    );
    expect(api.calls).toEqual([]);
    expect((await storedRows())[0]?.appId).toBe(4242);
  });

  it('answers exists when an app was stored during the conversion', async () => {
    const cookie = await manager(t);
    const state = await stateOf(cookie);
    api.answer('POST', CONVERSION, async () => {
      await storeApp(t.h.db, { key: KEY_BYTES });
      return { status: 201, body: converted };
    });
    expect(await callback(`code=the-code&state=${state}`, cookie)).toBe(
      result('exists'),
    );
    expect((await storedRows())[0]?.appId).toBe(4242);
  });

  it.each([400, 404, 422])(
    'answers refused when GitHub answers the conversion %i',
    async (status) => {
      const cookie = await manager(t);
      const state = await stateOf(cookie);
      api.answer('POST', CONVERSION, { status, body: {} });
      expect(await callback(`code=the-code&state=${state}`, cookie)).toBe(
        result('refused'),
      );
      expect(await storedRows()).toEqual([]);
    },
  );

  it('answers refused for a missing code, calling nothing', async () => {
    const cookie = await manager(t);
    const state = await stateOf(cookie);
    expect(await callback(`state=${state}`, cookie)).toBe(result('refused'));
    expect(api.calls).toEqual([]);
  });

  it.each([
    ['a 5xx', { status: 502, body: {} }],
    ['a network failure', new Error('connect ECONNREFUSED')],
    [
      'an answer without the pem',
      { status: 201, body: { ...converted, pem: undefined } },
    ],
    [
      'an answer without the owner',
      { status: 201, body: { ...converted, owner: null } },
    ],
    [
      'an answer whose id is not a number',
      { status: 201, body: { ...converted, id: '4321' } },
    ],
  ])('answers unreachable for %s', async (_, answer) => {
    const cookie = await manager(t);
    const state = await stateOf(cookie);
    api.answer('POST', CONVERSION, answer);
    expect(await callback(`code=the-code&state=${state}`, cookie)).toBe(
      result('unreachable'),
    );
    expect(await storedRows()).toEqual([]);
  });

  it('sends the code path-encoded', async () => {
    const cookie = await manager(t);
    const state = await stateOf(cookie);
    api.answer('POST', '/app-manifests/a%2Fb%3Fc/conversions', {
      status: 422,
      body: {},
    });
    expect(
      await callback(
        `code=${encodeURIComponent('a/b?c')}&state=${state}`,
        cookie,
      ),
    ).toBe(result('refused'));
  });

  it('clears no collection failure', async () => {
    const cookie = await manager(t);
    await t.h.db
      .insert(gitHostProject)
      .values({ remote: 'github.com/example-org/shop', error: 'Bad token' });
    const state = await stateOf(cookie);
    api.answer('POST', CONVERSION, { status: 201, body: converted });
    expect(await callback(`code=the-code&state=${state}`, cookie)).toBe(
      result('created'),
    );
    const [row] = await t.h.db.select().from(gitHostProject);
    expect(row?.error).toBe('Bad token');
  });
});
