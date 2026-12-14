import { describe, expect, it } from 'vitest';
import {
  DEFAULT_TOKEN_UNREADABLE,
  TOKEN_UNREADABLE,
  type TokenRow,
  effectiveToken,
  openToken,
} from './effective-token.ts';
import { NO_SECRET_KEY } from './git-host-kind.ts';
import { secretKey, encryptSecret } from './token-cipher.ts';

const KEY = Buffer.alloc(32, 5).toString('base64');
const KEY_BYTES = Buffer.from(KEY, 'base64');

const row = (values: Partial<TokenRow>): TokenRow => ({
  id: 7,
  remote: 'github.com/owner/shop',
  ciphertext: null,
  defaultCiphertext: null,
  defaultRemovals: null,
  ...values,
});

describe('effectiveToken', () => {
  it('is the own token of a github.com project, even with a default token stored', () => {
    expect(
      effectiveToken(row({ ciphertext: 'own', defaultCiphertext: 'default' })),
    ).toEqual({ source: 'project', projectId: 7, ciphertext: 'own' });
  });

  it('is the default token of github.com for a github.com project without its own', () => {
    expect(
      effectiveToken(row({ defaultCiphertext: 'default', defaultRemovals: 2 })),
    ).toEqual({
      source: 'default',
      host: 'github.com',
      ciphertext: 'default',
      removals: 2,
    });
  });

  it('is the default token of gitlab.com for a gitlab.com project', () => {
    expect(
      effectiveToken(
        row({ remote: 'gitlab.com/group/shop', defaultCiphertext: 'default' }),
      ),
    ).toEqual({
      source: 'default',
      host: 'gitlab.com',
      ciphertext: 'default',
      removals: 0,
    });
  });

  it('is none without any token, and never a default token on another host', () => {
    expect(effectiveToken(row({}))).toBeUndefined();
    for (const remote of [
      'github.example.test/owner/shop',
      'gitlab.example.test/group/shop',
      'www.github.com/owner/shop',
    ]) {
      expect(
        effectiveToken(row({ remote, defaultCiphertext: 'default' })),
      ).toBeUndefined();
    }
  });
});

describe('openToken', () => {
  const key = secretKey(KEY);

  it('decrypts an own token and a default token', () => {
    expect(
      openToken(key, {
        source: 'project',
        projectId: 7,
        ciphertext: encryptSecret(
          KEY_BYTES,
          { kind: 'project', projectId: 7 },
          'ghp_own',
        ),
      }),
    ).toEqual({ ok: true, token: 'ghp_own' });
    expect(
      openToken(key, {
        source: 'default',
        host: 'gitlab.com',
        ciphertext: encryptSecret(
          KEY_BYTES,
          { kind: 'default', host: 'gitlab.com' },
          'glpat',
        ),
        removals: 0,
      }),
    ).toEqual({ ok: true, token: 'glpat' });
  });

  it('names which token cannot be decrypted', () => {
    expect(
      openToken(key, { source: 'project', projectId: 7, ciphertext: 'x' }),
    ).toEqual({ ok: false, error: TOKEN_UNREADABLE });
    const other = encryptSecret(
      KEY_BYTES,
      { kind: 'default', host: 'gitlab.com' },
      'glpat',
    );
    expect(
      openToken(key, {
        source: 'default',
        host: 'github.com',
        ciphertext: other,
        removals: 0,
      }),
    ).toEqual({ ok: false, error: DEFAULT_TOKEN_UNREADABLE });
    expect(DEFAULT_TOKEN_UNREADABLE).toBe(
      'Default token cannot be decrypted: set it again',
    );
  });

  it('asks for the secret key without one', () => {
    expect(
      openToken(secretKey(undefined), {
        source: 'default',
        host: 'github.com',
        ciphertext: 'x',
        removals: 0,
      }),
    ).toEqual({ ok: false, error: NO_SECRET_KEY });
  });
});
