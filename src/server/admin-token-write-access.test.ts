import { describe, expect, it } from 'vitest';
import { get } from '../test/auth-app.ts';
import type { FakeAnswer } from '../test/fake-host-cli.ts';
import {
  FILE,
  LAB,
  LAB_FILE,
  LAB_PROJECT,
  REPO,
  SHOP,
  addProject,
  manager,
  putToken,
  send,
  useTokenHarness,
} from '../test/git-host-token.ts';

const t = useTokenHarness();
const SELF = 'personal_access_tokens/self';

async function github(
  headers: Record<string, string>,
  privateRepository = true,
): Promise<void> {
  await t.fake.answer(REPO, {
    status: 200,
    body: { default_branch: 'trunk', private: privateRepository },
    headers,
  });
  await t.fake.answer(FILE, { status: 200, body: { type: 'file' } });
}

async function gitlab(self: FakeAnswer): Promise<void> {
  await t.fake.answer(LAB_PROJECT, {
    status: 200,
    body: { default_branch: 'trunk' },
  });
  await t.fake.answer(LAB_FILE, { status: 200, body: { file_name: 'f' } });
  await t.fake.answer(SELF, self);
}

async function saved(response: Response): Promise<unknown> {
  expect(response.status).toBe(200);
  const body = (await response.json()) as Record<string, unknown>;
  return body['writeAccess'];
}

function putDefault(cookie: string, host: string, token: string) {
  return send(t, 'PUT', `/api/admin/git-host-tokens/${host}`, {
    cookie,
    body: { token },
  });
}

describe('writeAccess of a project token', () => {
  it('reads the scopes of a GitHub token from the repository call it already makes', async () => {
    const cookie = await manager(t);
    const id = await addProject(t, cookie, SHOP);
    const cases: [string, Record<string, string>, boolean, string][] = [
      ['ghp_a', { 'X-Oauth-Scopes': 'repo, read:org' }, true, 'yes'],
      ['ghp_b', { 'X-Oauth-Scopes': 'public_repo' }, false, 'yes'],
      ['ghp_c', { 'X-Oauth-Scopes': 'public_repo' }, true, 'no'],
      ['gho_d', { 'X-Oauth-Scopes': 'read:org' }, true, 'no'],
      ['ghp_e', { 'X-Oauth-Scopes': '' }, true, 'no'],
      ['ghp_f', {}, true, 'unknown'],
      ['github_pat_g', { 'X-Oauth-Scopes': '' }, true, 'unknown'],
    ];
    for (const [token, headers, privateRepository, writeAccess] of cases) {
      await github(headers, privateRepository);
      expect(await saved(await putToken(t, id, cookie, { token }))).toBe(
        writeAccess,
      );
    }
    const calls = await t.fake.calls();
    expect(calls).toHaveLength(cases.length * 2);
    expect(calls.filter((call) => call.args.includes('--include'))).toEqual(
      calls.filter((call) => call.args.at(-1) === REPO),
    );
  });

  it('stores a read-only token and keeps writeAccess out of the project list', async () => {
    const cookie = await manager(t);
    const id = await addProject(t, cookie, SHOP);
    await github({ 'X-Oauth-Scopes': 'read:org' });
    expect(await saved(await putToken(t, id, cookie, { token: 'ghp_r' }))).toBe(
      'no',
    );
    const list = await get(t.h.app(), '/api/admin/projects', cookie);
    const text = await list.text();
    expect(text).not.toContain('writeAccess');
    expect(JSON.parse(text)).toMatchObject({
      projects: [{ id, tokenSet: true }],
    });
  });

  it('reads the scopes of a GitLab token with one more call', async () => {
    const cookie = await manager(t);
    const id = await addProject(t, cookie, LAB);
    const cases: [FakeAnswer, string][] = [
      [{ status: 200, body: { scopes: ['api'] } }, 'yes'],
      [{ status: 200, body: { scopes: ['read_api'] } }, 'no'],
      [{ status: 403 }, 'unknown'],
      [{ status: 404 }, 'unknown'],
      [{ status: 401 }, 'unknown'],
      [{ status: 200, text: 'not json' }, 'unknown'],
      [{ status: 200, body: { scopes: 'api' } }, 'unknown'],
    ];
    for (const [self, writeAccess] of cases) {
      await gitlab(self);
      const response = await putToken(t, id, cookie, {
        gitHost: 'gitlab',
        token: 'glpat-x',
      });
      expect(await saved(response)).toBe(writeAccess);
    }
    const calls = await t.fake.calls();
    expect(calls.map((call) => call.args)).toContainEqual([
      'api',
      '--hostname',
      'git.example.test',
      SELF,
    ]);
    expect(calls).toHaveLength(cases.length * 3);
  });

  it('answers unknown when the GitLab scopes call times out', async () => {
    const cookie = await manager(t);
    const id = await addProject(t, cookie, LAB);
    await gitlab({ hang: true });
    const response = await putToken(t, id, cookie, {
      gitHost: 'gitlab',
      token: 'glpat-x',
    });
    expect(await saved(response)).toBe('unknown');
  });

  it('answers a refusal without writeAccess and does not read the scopes', async () => {
    const cookie = await manager(t);
    const id = await addProject(t, cookie, LAB);
    await t.fake.answer(LAB_PROJECT, { status: 401 });
    await t.fake.answer(SELF, { status: 200, body: { scopes: ['api'] } });
    const response = await putToken(t, id, cookie, {
      gitHost: 'gitlab',
      token: 'glpat-x',
    });
    expect(response.status).toBe(422);
    expect(await response.json()).toEqual({
      error: 'Bad token',
      field: 'token',
    });
    const calls = await t.fake.calls();
    expect(calls.map((call) => call.args.at(-1))).toEqual([LAB_PROJECT]);
  });
});

describe('writeAccess of a default token', () => {
  it('reads unknown for a GitHub token with only public_repo, and the other scopes', async () => {
    const cookie = await manager(t);
    const cases: [string, Record<string, string>, string][] = [
      ['ghp_a', { 'X-Oauth-Scopes': 'repo' }, 'yes'],
      ['ghp_b', { 'X-Oauth-Scopes': 'public_repo' }, 'unknown'],
      ['ghp_c', { 'X-Oauth-Scopes': 'gist' }, 'no'],
      ['ghp_d', {}, 'unknown'],
      ['ghs_e', { 'X-Oauth-Scopes': 'gist' }, 'unknown'],
    ];
    for (const [token, headers, writeAccess] of cases) {
      await t.fake.answer('user', {
        status: 200,
        body: { login: 'someone' },
        headers,
      });
      expect(await saved(await putDefault(cookie, 'github.com', token))).toBe(
        writeAccess,
      );
    }
    expect(await t.fake.calls()).toHaveLength(cases.length);
  });

  it('reads the scopes of a gitlab.com token and keeps writeAccess out of the list', async () => {
    const cookie = await manager(t);
    await t.fake.answer('user', { status: 200, body: { username: 'someone' } });
    await t.fake.answer(SELF, { status: 200, body: { scopes: ['read_api'] } });
    expect(await saved(await putDefault(cookie, 'gitlab.com', 'glpat'))).toBe(
      'no',
    );
    const calls = await t.fake.calls();
    expect(calls.map((call) => call.args)).toEqual([
      ['api', '--hostname', 'gitlab.com', 'user'],
      ['api', '--hostname', 'gitlab.com', SELF],
    ]);
    const list = await get(t.h.app(), '/api/admin/git-host-tokens', cookie);
    expect(await list.text()).not.toContain('writeAccess');
  });

  it('answers a refusal without writeAccess', async () => {
    const cookie = await manager(t);
    await t.fake.answer('user', { status: 401 });
    const response = await putDefault(cookie, 'github.com', 'ghp_x');
    expect(response.status).toBe(422);
    expect(await response.json()).toEqual({
      error: 'Bad token',
      field: 'token',
    });
  });
});
