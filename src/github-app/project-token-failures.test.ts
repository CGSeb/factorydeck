import { describe, expect, it } from 'vitest';
import { NO_SECRET_KEY } from '../team/git-host-kind.ts';
import { installationAnswer, storeApp } from '../test/github-app.ts';
import {
  KEY,
  LOOKUP,
  type AppTokensTest,
  mintPath,
  useAppTokens,
  withDefault,
} from '../test/github-app-tokens.ts';
import {
  APP_CANNOT_READ,
  APP_CREDENTIALS_REFUSED,
  APP_KEY_UNREADABLE,
  GITHUB_UNREACHABLE,
} from './service.ts';

const t: AppTokensTest = useAppTokens();

describe('the failures of the GitHub App tokens', () => {
  it.each([
    [{ status: 401, body: {} }, APP_CREDENTIALS_REFUSED],
    [{ status: 403, body: {} }, APP_CANNOT_READ],
    [{ status: 500, body: {} }, GITHUB_UNREACHABLE],
    [{ status: 200, body: { id: 'x' } }, GITHUB_UNREACHABLE],
    [new Error('socket hang up'), GITHUB_UNREACHABLE],
  ])(
    'fails without falling through on a lookup answering %j',
    async (answer, error) => {
      await storeApp(t.db, { key: KEY });
      t.api.answer('GET', LOOKUP, answer);
      expect(await t.opened(t.service(), withDefault())).toEqual({
        ok: false,
        error,
      });
      expect(await t.repositoryRows()).toEqual([]);
    },
  );

  it.each([
    [{ status: 401, body: {} }, APP_CREDENTIALS_REFUSED],
    [{ status: 403, body: { message: 'suspended' } }, APP_CANNOT_READ],
    [{ status: 502, body: {} }, GITHUB_UNREACHABLE],
    [{ status: 201, body: { token: 'ghs' } }, GITHUB_UNREACHABLE],
  ])(
    'fails without falling through on a token request answering %j',
    async (answer, error) => {
      await storeApp(t.db, { key: KEY });
      t.api.answer('GET', LOOKUP, installationAnswer(77));
      t.api.answer('POST', mintPath(77), answer);
      expect(await t.opened(t.service(), withDefault())).toEqual({
        ok: false,
        error,
      });
    },
  );

  it('fails when the private key cannot be decrypted, without calling GitHub', async () => {
    await storeApp(t.db, { key: Buffer.alloc(32, 4) });
    expect(await t.opened(t.service(), withDefault())).toEqual({
      ok: false,
      error: APP_KEY_UNREADABLE,
    });
    expect(t.api.calls).toEqual([]);
  });

  it('fails when the decrypted private key is not a key', async () => {
    await storeApp(t.db, { key: KEY, pem: 'not a key' });
    expect(await t.opened(t.service(), withDefault())).toEqual({
      ok: false,
      error: APP_KEY_UNREADABLE,
    });
  });

  it('fails without the secret key', async () => {
    await storeApp(t.db, { key: KEY });
    expect(await t.opened(t.service(''), withDefault())).toEqual({
      ok: false,
      error: NO_SECRET_KEY,
    });
  });
});
