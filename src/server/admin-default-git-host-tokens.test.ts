import { eq } from 'drizzle-orm';
import { describe, expect, it } from 'vitest';
import {
  account,
  defaultGitHostToken,
  gitHostProject,
  project,
} from '../db/schema.ts';
import { decryptSecret } from '../team/token-cipher.ts';
import { get, signedIn } from '../test/auth-app.ts';
import {
  KEY,
  type TokenHarness,
  addProject,
  manager,
  send,
  useTokenHarness,
} from '../test/git-host-token.ts';

const t: TokenHarness = useTokenHarness();
const PATH = '/api/admin/git-host-tokens';
const KEY_BYTES = Buffer.from(KEY, 'base64');

const unset = (host: string, gitHost: string, projects: number) => ({
  host,
  gitHost,
  tokenSet: false,
  tokenSetAt: null,
  tokenSetBy: null,
  projects,
});

async function listed(cookie: string): Promise<[number, unknown]> {
  const response = await get(t.h.app(), PATH, cookie);
  return [response.status, await response.json()];
}

function putDefault(cookie: string, host: string, body: unknown) {
  return send(t, 'PUT', `${PATH}/${host}`, { cookie, body });
}

function deleteDefault(cookie: string, host: string) {
  return send(t, 'DELETE', `${PATH}/${host}`, { cookie });
}

async function row(host: string) {
  const [stored] = await t.h.db
    .select()
    .from(defaultGitHostToken)
    .where(eq(defaultGitHostToken.host, host));
  return stored;
}

async function giveOwnToken(id: number): Promise<void> {
  await t.h.db
    .update(project)
    .set({ tokenCiphertext: 'v1:own:token:here' })
    .where(eq(project.id, id));
}

async function addProjects(cookie: string) {
  const hub = await addProject(t, cookie, 'https://github.com/owner/shop.git');
  const owned = await addProject(t, cookie, 'git@github.com:owner/blog.git');
  await giveOwnToken(owned);
  const lab = await addProject(t, cookie, 'https://gitlab.com/group/shop');
  const other = await addProject(t, cookie, 'git@git.example.test:g/shop.git');
  return { hub, owned, lab, other };
}

async function okUser(): Promise<void> {
  await t.fake.answer('user', { status: 200, body: { login: 'someone' } });
}

describe('GET /api/admin/git-host-tokens', () => {
  it('answers both hosts in order with no row, counting no project while no default token is stored', async () => {
    const cookie = await manager(t);
    expect(await listed(cookie)).toEqual([
      200,
      {
        status: 'ok',
        refreshSeconds: 10,
        secretKey: true,
        tokens: [
          unset('github.com', 'github', 0),
          unset('gitlab.com', 'gitlab', 0),
        ],
      },
    ]);
    await addProjects(cookie);
    t.h.secretKey = undefined;
    expect(await listed(cookie)).toEqual([
      200,
      {
        status: 'ok',
        refreshSeconds: 10,
        secretKey: false,
        tokens: [
          unset('github.com', 'github', 0),
          unset('gitlab.com', 'gitlab', 0),
        ],
      },
    ]);
  });

  it('shows a token set and who set it, then unset after a removal', async () => {
    const cookie = await manager(t);
    await addProjects(cookie);
    await okUser();
    expect(
      (await putDefault(cookie, 'github.com', { token: 'tok' })).status,
    ).toBe(200);
    const [, withToken] = await listed(cookie);
    expect(withToken).toMatchObject({
      tokens: [
        {
          host: 'github.com',
          tokenSet: true,
          tokenSetAt: t.h.clock.toISOString(),
          tokenSetBy: { name: 'Ada' },
          projects: 1,
        },
        unset('gitlab.com', 'gitlab', 0),
      ],
    });
    expect((await deleteDefault(cookie, 'github.com')).status).toBe(204);
    const [, removed] = await listed(cookie);
    expect(removed).toMatchObject({
      tokens: [
        unset('github.com', 'github', 0),
        unset('gitlab.com', 'gitlab', 0),
      ],
    });
  });

  it('answers 503 while the database is unreachable, and 403 for a dev', async () => {
    const cookie = await manager(t);
    const down = await get(t.h.app(false), PATH, cookie);
    expect(down.status).toBe(503);
    expect(await down.json()).toEqual({
      status: 'unreachable',
      refreshSeconds: 10,
    });
    await t.h.addAccount('dev@example.test');
    const dev = await signedIn(t.h.app(), 'dev@example.test');
    const refused = await get(t.h.app(), PATH, dev);
    expect(refused.status).toBe(403);
    expect(await refused.json()).toEqual({ error: 'Managers only' });
  });
});

describe('PUT /api/admin/git-host-tokens/<host>', () => {
  it('checks the account with gh, stores the token encrypted for its host and never answers it', async () => {
    const cookie = await manager(t);
    const { hub } = await addProjects(cookie);
    await okUser();
    const response = await putDefault(cookie, 'github.com', {
      token: '  ghp_default  ',
      gitHost: 'gitlab',
      extra: 1,
    });
    expect(response.status).toBe(200);
    const text = await response.text();
    expect(text).not.toContain('ghp_default');
    expect(JSON.parse(text)).toEqual({
      host: 'github.com',
      gitHost: 'github',
      tokenSet: true,
      tokenSetAt: t.h.clock.toISOString(),
      tokenSetBy: { name: 'Ada' },
      projects: 1,
      writeAccess: 'unknown',
    });
    const stored = await row('github.com');
    const ciphertext = stored?.tokenCiphertext ?? '';
    expect(ciphertext).not.toContain('ghp_default');
    expect(
      decryptSecret(
        KEY_BYTES,
        { kind: 'default', host: 'github.com' },
        ciphertext,
      ),
    ).toBe('ghp_default');
    expect(
      decryptSecret(KEY_BYTES, { kind: 'project', projectId: hub }, ciphertext),
    ).toBeUndefined();
    expect(stored?.removals).toBe(0);
    const [call, ...more] = await t.fake.calls();
    expect(more).toEqual([]);
    expect(call?.cli).toBe('gh');
    expect(call?.args).toEqual([
      'api',
      '--hostname',
      'github.com',
      '--include',
      'user',
    ]);
    expect(call?.env).toMatchObject({
      GH_TOKEN: 'ghp_default',
      GH_ENTERPRISE_TOKEN: 'ghp_default',
      GH_PROMPT_DISABLED: '1',
    });
    expect(call?.env['GH_HOST']).toBeUndefined();
    expect(call?.env['GH_CONFIG_DIR']).toContain('factorydeck-host-cli-');
    expect(call?.cwd).toContain('factorydeck-host-cli-');
    const [, list] = await listed(cookie);
    const body = JSON.stringify(list);
    expect(body).not.toContain('ghp_default');
    expect(body).not.toContain(ciphertext);
  });

  it('checks a gitlab.com token with glab and replaces a token saved again', async () => {
    const cookie = await manager(t);
    await okUser();
    expect(
      (await putDefault(cookie, 'gitlab.com', { token: 'glpat-one' })).status,
    ).toBe(200);
    const [call] = await t.fake.calls();
    expect(call?.cli).toBe('glab');
    expect(call?.args).toEqual(['api', '--hostname', 'gitlab.com', 'user']);
    expect(call?.env).toMatchObject({
      GITLAB_TOKEN: 'glpat-one',
      GITLAB_HOST: 'gitlab.com',
    });
    expect(call?.env['GH_TOKEN']).toBeUndefined();
    expect(call?.env['GLAB_CONFIG_DIR']).toContain('factorydeck-host-cli-');
    t.h.clock = new Date(t.h.clock.getTime() + 60_000);
    const second = await putDefault(cookie, 'gitlab.com', {
      token: 'glpat-two',
    });
    expect(await second.json()).toMatchObject({
      tokenSetAt: t.h.clock.toISOString(),
    });
    const stored = await row('gitlab.com');
    expect(
      decryptSecret(
        KEY_BYTES,
        { kind: 'default', host: 'gitlab.com' },
        stored?.tokenCiphertext ?? '',
      ),
    ).toBe('glpat-two');
    expect(
      decryptSecret(
        KEY_BYTES,
        { kind: 'default', host: 'github.com' },
        stored?.tokenCiphertext ?? '',
      ),
    ).toBeUndefined();
  });

  it('clears no collection failure, and keeps the token once its manager is deleted', async () => {
    const cookie = await manager(t);
    await addProjects(cookie);
    await t.h.db.insert(gitHostProject).values({
      remote: 'github.com/owner/shop',
      error: 'No git host token',
      errorGitHost: 'github',
    });
    await okUser();
    expect(
      (await putDefault(cookie, 'github.com', { token: 'tok' })).status,
    ).toBe(200);
    const [failure] = await t.h.db.select().from(gitHostProject);
    expect(failure?.error).toBe('No git host token');
    await t.h.addAccount('eve@example.test', { role: 'manager', name: 'Eve' });
    const eve = await signedIn(t.h.app(), 'eve@example.test');
    await t.h.db.delete(account).where(eq(account.email, 'ada@example.test'));
    const [, list] = await listed(eve);
    expect(list).toMatchObject({
      tokens: [{ host: 'github.com', tokenSet: true, tokenSetBy: null }, {}],
    });
    expect((await row('github.com'))?.setBy).toBeNull();
  });
});
