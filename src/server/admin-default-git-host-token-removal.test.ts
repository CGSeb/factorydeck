import { eq } from 'drizzle-orm';
import { describe, expect, it } from 'vitest';
import { defaultGitHostToken, gitHostProject, project } from '../db/schema.ts';
import {
  type TokenHarness,
  addProject,
  manager,
  send,
  useTokenHarness,
} from '../test/git-host-token.ts';

const t: TokenHarness = useTokenHarness();
const PATH = '/api/admin/git-host-tokens';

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

describe('DELETE /api/admin/git-host-tokens/<host>', () => {
  it('inserts the row when there is none and adds to its removals, without the secret key', async () => {
    const cookie = await manager(t);
    t.h.secretKey = undefined;
    const first = await deleteDefault(cookie, 'gitlab.com');
    expect(first.status).toBe(204);
    expect(await first.text()).toBe('');
    expect(await row('gitlab.com')).toEqual({
      host: 'gitlab.com',
      tokenCiphertext: null,
      setAt: null,
      setBy: null,
      removals: 1,
    });
    expect(await row('github.com')).toBeUndefined();
    expect((await deleteDefault(cookie, 'gitlab.com')).status).toBe(204);
    expect((await row('gitlab.com'))?.removals).toBe(2);
  });

  it('empties a stored token and adds one to its removals', async () => {
    const cookie = await manager(t);
    await okUser();
    await putDefault(cookie, 'github.com', { token: 'tok' });
    await deleteDefault(cookie, 'github.com');
    expect(await row('github.com')).toEqual({
      host: 'github.com',
      tokenCiphertext: null,
      setAt: null,
      setBy: null,
      removals: 1,
    });
  });

  it('clears the collection failures of the counted projects only', async () => {
    const cookie = await manager(t);
    await addProjects(cookie);
    const failing = [
      'github.com/owner/shop',
      'github.com/owner/blog',
      'gitlab.com/group/shop',
      'git.example.test/g/shop',
    ];
    await t.h.db.insert(gitHostProject).values(
      failing.map((remote) => ({
        remote,
        error: 'Bad token',
        errorGitHost: 'github',
      })),
    );
    expect((await deleteDefault(cookie, 'github.com')).status).toBe(204);
    const rows = await t.h.db
      .select({
        remote: gitHostProject.remote,
        error: gitHostProject.error,
        errorGitHost: gitHostProject.errorGitHost,
      })
      .from(gitHostProject);
    expect(
      Object.fromEntries(rows.map((stored) => [stored.remote, stored])),
    ).toEqual({
      'github.com/owner/shop': {
        remote: 'github.com/owner/shop',
        error: null,
        errorGitHost: null,
      },
      'github.com/owner/blog': {
        remote: 'github.com/owner/blog',
        error: 'Bad token',
        errorGitHost: 'github',
      },
      'gitlab.com/group/shop': {
        remote: 'gitlab.com/group/shop',
        error: 'Bad token',
        errorGitHost: 'github',
      },
      'git.example.test/g/shop': {
        remote: 'git.example.test/g/shop',
        error: 'Bad token',
        errorGitHost: 'github',
      },
    });
  });

  it('answers 404 for another host, then 503 while the database is unreachable', async () => {
    const cookie = await manager(t);
    for (const host of [
      'GitHub.com',
      'bitbucket.org',
      'github.com.example.test',
    ]) {
      const response = await deleteDefault(cookie, host);
      expect(response.status).toBe(404);
      expect(await response.json()).toEqual({ error: 'Not found' });
    }
    const down = await t.h.app(false).request(`${PATH}/github.com`, {
      method: 'DELETE',
      headers: { cookie },
    });
    expect(down.status).toBe(503);
    expect(await down.json()).toEqual({
      status: 'unreachable',
      refreshSeconds: 10,
    });
    expect(await row('github.com')).toBeUndefined();
  });
});
