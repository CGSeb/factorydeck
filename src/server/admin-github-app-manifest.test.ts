import { beforeEach, describe, expect, it } from 'vitest';
import { manifestOf } from '../github-app/manifest.ts';
import { signedIn } from '../test/auth-app.ts';
import {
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
const PATH = '/api/admin/github-app/manifest';
let api: FakeGithubApi;

beforeEach(() => {
  api = fakeGithubApi();
  t.h.githubApi = api.transport;
});

function post(cookie: string, body?: unknown, up = true) {
  return Promise.resolve(
    t.h.app(up).request(PATH, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        cookie,
        host: 'deck.example.test:4318',
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    }),
  );
}

interface Manifest {
  action: string;
  manifest: string;
}

async function manifestOfAnswer(response: Response) {
  expect(response.status).toBe(200);
  const body = (await response.json()) as Manifest;
  const state = new URL(body.action).searchParams.get('state') ?? '';
  return { body, state, manifest: JSON.parse(body.manifest) as unknown };
}

describe('POST /api/admin/github-app/manifest', () => {
  it('answers 401 without a session and 403 to a dev', async () => {
    expect((await post('')).status).toBe(401);
    await t.h.addAccount('dev@example.test', { role: 'dev' });
    const dev = await signedIn(t.h.app(), 'dev@example.test');
    const refused = await post(dev, {});
    expect(refused.status).toBe(403);
    expect(await refused.json()).toEqual({ error: 'Managers only' });
  });

  it('answers the action of the personal account and the manifest of the request origin', async () => {
    const cookie = await manager(t);
    for (const body of [undefined, {}, { owner: null }, { owner: '  ' }]) {
      const {
        body: answer,
        state,
        manifest,
      } = await manifestOfAnswer(await post(cookie, body));
      expect(answer.action).toBe(
        `https://github.com/settings/apps/new?state=${state}`,
      );
      expect(state).toMatch(/^[A-Za-z0-9_-]{43}$/);
      const name = (manifest as { name: string }).name;
      expect(name).toMatch(/^FactoryDeck deck\.example\.test [a-z2-7]{4}$/);
      expect(manifest).toEqual(
        manifestOf('http://deck.example.test:4318', name),
      );
    }
    expect(api.calls).toEqual([]);
  });

  it('answers the action of an organisation, trimmed, and ignores unknown fields', async () => {
    const cookie = await manager(t);
    const { body } = await manifestOfAnswer(
      await post(cookie, { owner: ' Example-Org ', extra: true }),
    );
    expect(body.action).toMatch(
      /^https:\/\/github\.com\/organizations\/Example-Org\/settings\/apps\/new\?state=[\w-]{43}$/,
    );
  });

  it('builds the manifest on FACTORYDECK_PUBLIC_URL when it is set', async () => {
    const cookie = await manager(t);
    t.h.publicUrl = 'https://factory.example.test';
    const { manifest } = await manifestOfAnswer(await post(cookie, {}));
    expect(manifest).toMatchObject({
      url: 'https://factory.example.test',
      redirect_url:
        'https://factory.example.test/api/admin/github-app/callback',
      setup_url: 'https://factory.example.test/projects#github-app',
    });
  });

  it('gives a new state at each call', async () => {
    const cookie = await manager(t);
    const first = await manifestOfAnswer(await post(cookie, {}));
    const second = await manifestOfAnswer(await post(cookie, {}));
    expect(second.state).not.toBe(first.state);
  });

  it('reads a body that is not a JSON object as empty', async () => {
    const cookie = await manager(t);
    for (const body of [['org'], 'org', 42]) {
      const { body: answer } = await manifestOfAnswer(await post(cookie, body));
      expect(answer.action).toMatch(/^https:\/\/github\.com\/settings\//);
    }
  });

  it.each([42, true, '-org', 'org-', 'my--org', 'a'.repeat(40), 'my_org'])(
    'answers 400 for the owner %j',
    async (owner) => {
      const cookie = await manager(t);
      const response = await post(cookie, { owner });
      expect(response.status).toBe(400);
      expect(await response.json()).toEqual({
        error: 'Not a GitHub account name',
        field: 'owner',
      });
    },
  );

  it('answers 503 while the database is unreachable, before the owner', async () => {
    const cookie = await manager(t);
    let checks = 0;
    t.h.databaseUp = () => (checks += 1) === 1;
    const response = await post(cookie, { owner: 42 });
    expect(response.status).toBe(503);
    expect(await response.json()).toEqual({
      status: 'unreachable',
      refreshSeconds: 10,
    });
  });

  it('checks the owner before the secret key, then answers 503 without the key', async () => {
    const cookie = await manager(t);
    t.h.secretKey = undefined;
    expect((await post(cookie, { owner: 42 })).status).toBe(400);
    const response = await post(cookie, {});
    expect(response.status).toBe(503);
    expect(await response.json()).toEqual({
      error: 'No secret key: set FACTORYDECK_SECRET_KEY',
    });
  });

  it('answers 409 when an app is already stored', async () => {
    const cookie = await manager(t);
    await storeApp(t.h.db, { key: Buffer.from(KEY, 'base64') });
    const response = await post(cookie, { owner: 'example-org' });
    expect(response.status).toBe(409);
    expect(await response.json()).toEqual({
      error: 'A GitHub App is already connected',
    });
  });

  it('answers 409 after the secret key check', async () => {
    const cookie = await manager(t);
    await storeApp(t.h.db, { key: Buffer.from(KEY, 'base64') });
    t.h.secretKey = undefined;
    expect((await post(cookie, {})).status).toBe(503);
  });

  it('accepts a body sent without JSON content type only when empty', async () => {
    const cookie = await manager(t);
    const response = await Promise.resolve(
      t.h.app().request(PATH, { method: 'POST', headers: { cookie } }),
    );
    expect(response.status).toBe(200);
    expect(await send(t, 'POST', PATH, { cookie, body: {} })).toHaveProperty(
      'status',
      200,
    );
  });
});
