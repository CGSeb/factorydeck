import { describe, expect, it } from 'vitest';
import { defaultGitHostToken } from '../db/schema.ts';
import type { FakeAnswer } from '../test/fake-host-cli.ts';
import { hostCliRunner } from '../team/host-cli.ts';
import { signedIn } from '../test/auth-app.ts';
import {
  type TokenHarness,
  manager,
  send,
  useTokenHarness,
} from '../test/git-host-token.ts';

const t: TokenHarness = useTokenHarness();
const PATH = '/api/admin/git-host-tokens';

async function answerOf(
  response: Response | Promise<Response>,
): Promise<[number, unknown]> {
  const answer = await response;
  return [answer.status, await answer.json()];
}

function putDefault(cookie: string, host: string, body: unknown) {
  return send(t, 'PUT', `${PATH}/${host}`, { cookie, body });
}

async function nothingStored(): Promise<void> {
  expect(await t.h.db.select().from(defaultGitHostToken)).toEqual([]);
}

const token = (error: string) => ({ error, field: 'token' });

describe('PUT /api/admin/git-host-tokens/<host> refuses, in order', () => {
  it('403 for a dev, then 404 for another host than the two, matched exactly', async () => {
    const cookie = await manager(t);
    await t.h.addAccount('dev@example.test');
    const dev = await signedIn(t.h.app(), 'dev@example.test');
    expect(await answerOf(putDefault(dev, 'github.com', {}))).toEqual([
      403,
      { error: 'Managers only' },
    ]);
    for (const host of [
      'GitHub.com',
      'GITLAB.COM',
      'bitbucket.org',
      'github.example.test',
      'github.com.example.test',
      'www.github.com',
    ]) {
      expect(
        await answerOf(putDefault(cookie, host, { token: 'tok' })),
      ).toEqual([404, { error: 'Not found' }]);
    }
    expect(
      await answerOf(putDefault(cookie, 'github.com/extra', { token: 'tok' })),
    ).toEqual([404, { error: 'Not found' }]);
    expect(await t.fake.calls()).toEqual([]);
  });

  it('503 while the database is unreachable, before the body', async () => {
    const cookie = await manager(t);
    const down = await t.h.app(false).request(`${PATH}/github.com`, {
      method: 'PUT',
      headers: { 'content-type': 'application/json', cookie },
      body: '{}',
    });
    expect(await answerOf(down)).toEqual([
      503,
      { status: 'unreachable', refreshSeconds: 10 },
    ]);
  });

  it('400 for a missing, empty, blank or non-text token, or one too long', async () => {
    const cookie = await manager(t);
    const required = token('Token is required');
    for (const body of [
      {},
      { token: '' },
      { token: '  \n ' },
      { token: 42 },
      { token: null },
      { token: ['tok'] },
      ['tok'],
      'tok',
    ]) {
      expect(await answerOf(putDefault(cookie, 'github.com', body))).toEqual([
        400,
        required,
      ]);
    }
    const notJson = await t.h.app().request(`${PATH}/gitlab.com`, {
      method: 'PUT',
      headers: { 'content-type': 'application/json', cookie },
      body: '{not json',
    });
    expect(await answerOf(notJson)).toEqual([400, required]);
    expect(
      await answerOf(
        putDefault(cookie, 'github.com', { token: 'x'.repeat(1001) }),
      ),
    ).toEqual([400, token('At most 1000 characters')]);
    expect(await t.fake.calls()).toEqual([]);
    await nothingStored();
  });

  it('accepts a token of exactly 1000 characters once trimmed', async () => {
    const cookie = await manager(t);
    await t.fake.answer('user', { status: 200, body: { login: 'someone' } });
    const response = await putDefault(cookie, 'github.com', {
      token: ` ${'x'.repeat(1000)} `,
    });
    expect(response.status).toBe(200);
  });

  it('503 for a missing or invalid secret key, before the CLI', async () => {
    const cookie = await manager(t);
    t.h.hostCli = hostCliRunner({ commands: { github: '/no/such/gh' } });
    const noKey = { error: 'No secret key: set FACTORYDECK_SECRET_KEY' };
    for (const key of [undefined, '', 'c2hvcnQ=', 'not base64!']) {
      t.h.secretKey = key;
      expect(
        await answerOf(putDefault(cookie, 'github.com', { token: 'tok' })),
      ).toEqual([503, noKey]);
    }
    await nothingStored();
  });

  it('503 for a missing gh or glab, before the check', async () => {
    const cookie = await manager(t);
    t.h.hostCli = hostCliRunner({
      commands: { github: '/no/such/gh', gitlab: '/no/such/glab' },
    });
    expect(
      await answerOf(putDefault(cookie, 'github.com', { token: 'tok' })),
    ).toEqual([503, { error: 'gh not found on the server' }]);
    expect(
      await answerOf(putDefault(cookie, 'gitlab.com', { token: 'tok' })),
    ).toEqual([503, { error: 'glab not found on the server' }]);
    await nothingStored();
  });

  async function refusedWith(
    cookie: string,
    host: string,
    answer: FakeAnswer,
    error: string,
  ): Promise<void> {
    await t.fake.answer('user', answer);
    const response = await putDefault(cookie, host, { token: 'secret_tok' });
    expect(response.status).toBe(422);
    const text = await response.text();
    expect(text).not.toContain('secret_tok');
    expect(JSON.parse(text)).toEqual(token(error.replace('<host>', host)));
  }

  const CASES: [FakeAnswer, string][] = [
    [{ status: 401 }, 'Bad token'],
    [{ status: 403 }, 'Token cannot read its account'],
    [{ status: 429 }, 'Token cannot read its account'],
    [{ status: 404 }, 'Could not reach <host>'],
    [{ status: 400 }, 'Could not reach <host>'],
    [{ status: 500 }, 'Could not reach <host>'],
    [{ status: 502 }, 'Could not reach <host>'],
    [{ stderr: 'dial tcp: lookup failed' }, 'Could not reach <host>'],
    [{ status: 200, text: 'not json' }, 'Could not reach <host>'],
    [{ status: 200, body: ['not', 'an', 'account'] }, 'Could not reach <host>'],
  ];

  it.each(['github.com', 'gitlab.com'])(
    "422 with the check's failure on %s, never with the token, storing nothing",
    async (host) => {
      const cookie = await manager(t);
      for (const [answer, error] of CASES) {
        await refusedWith(cookie, host, answer, error);
      }
      expect(await t.fake.calls()).toHaveLength(CASES.length);
      await nothingStored();
    },
  );

  it.each(['github.com', 'gitlab.com'])(
    '422 Could not reach %s when the CLI times out',
    async (host) => {
      const cookie = await manager(t);
      await refusedWith(cookie, host, { hang: true }, 'Could not reach <host>');
      expect(await t.fake.calls()).toHaveLength(1);
      await nothingStored();
    },
  );

  it('422 Could not reach <host> when the server cannot make its temporary folder', async () => {
    const cookie = await manager(t);
    await t.fake.answer('user', { status: 200, body: { login: 'someone' } });
    t.h.hostCli = hostCliRunner({
      ...t.fake.options(),
      tempRoot: `${t.fake.folder}/answers.json`,
    });
    expect(
      await answerOf(putDefault(cookie, 'github.com', { token: 'tok' })),
    ).toEqual([422, token('Could not reach github.com')]);
    await nothingStored();
  });
});
