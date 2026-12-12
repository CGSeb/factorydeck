import { describe, expect, it } from 'vitest';
import {
  decryptConnectionToken,
  decryptDefaultToken,
  decryptGithubAppSecret,
  decryptToken,
  encryptConnectionToken,
  encryptDefaultToken,
  encryptGithubAppSecret,
  encryptToken,
  secretKey,
} from './token-cipher.ts';

const KEY_TEXT = Buffer.alloc(32, 7).toString('base64');
const KEY = Buffer.alloc(32, 7);

describe('secretKey', () => {
  it('reads 32 bytes of standard base64, trimmed', () => {
    expect(secretKey(KEY_TEXT)).toEqual({ status: 'ok', key: KEY });
    expect(secretKey(`  ${KEY_TEXT}\n`)).toEqual({ status: 'ok', key: KEY });
  });

  it('counts an empty or blank value as unset', () => {
    expect(secretKey(undefined)).toEqual({ status: 'missing' });
    expect(secretKey('')).toEqual({ status: 'missing' });
    expect(secretKey('   ')).toEqual({ status: 'missing' });
  });

  it('refuses another length, base64url and text that is not base64', () => {
    const urlSafe = Buffer.alloc(32, 251).toString('base64url');
    for (const value of [
      Buffer.alloc(16, 1).toString('base64'),
      Buffer.alloc(33, 1).toString('base64'),
      urlSafe,
      KEY_TEXT.slice(0, -1),
      `${KEY_TEXT}=`,
      'not a key at all',
    ]) {
      expect(secretKey(value)).toEqual({ status: 'invalid' });
    }
  });
});

describe('encryptToken', () => {
  it('stores v1:<iv>:<tag>:<ciphertext> in unpadded base64url and reads it back', () => {
    const stored = encryptToken(KEY, 4, 'ghp_example');
    expect(stored).toMatch(
      /^v1:[A-Za-z0-9_-]{16}:[A-Za-z0-9_-]{22}:[A-Za-z0-9_-]+$/,
    );
    expect(stored).not.toContain('ghp_example');
    expect(decryptToken(KEY, 4, stored)).toBe('ghp_example');
  });

  it('uses a new IV for each encryption', () => {
    expect(encryptToken(KEY, 4, 'same')).not.toBe(encryptToken(KEY, 4, 'same'));
  });

  it('does not decrypt for another project, another key or a changed text', () => {
    const stored = encryptToken(KEY, 4, 'ghp_example');
    expect(decryptToken(KEY, 5, stored)).toBeUndefined();
    expect(decryptToken(Buffer.alloc(32, 8), 4, stored)).toBeUndefined();
    const [version, iv, tag, ciphertext = ''] = stored.split(':');
    const changed = `${ciphertext.startsWith('A') ? 'B' : 'A'}${ciphertext.slice(1)}`;
    expect(
      decryptToken(KEY, 4, [version, iv, tag, changed].join(':')),
    ).toBeUndefined();
    for (const bad of ['', 'v2:a:b:c', 'v1:a:b', 'v1:***:b:c']) {
      expect(decryptToken(KEY, 4, bad)).toBeUndefined();
    }
  });
});

describe('encryptDefaultToken', () => {
  it('reads back a default token bound to its host only', () => {
    const stored = encryptDefaultToken(KEY, 'github.com', 'ghp_default');
    expect(stored).toMatch(
      /^v1:[A-Za-z0-9_-]{16}:[A-Za-z0-9_-]{22}:[A-Za-z0-9_-]+$/,
    );
    expect(stored).not.toContain('ghp_default');
    expect(decryptDefaultToken(KEY, 'github.com', stored)).toBe('ghp_default');
    expect(decryptDefaultToken(KEY, 'gitlab.com', stored)).toBeUndefined();
  });

  it('refuses a project ciphertext as a default token, and the other way round', () => {
    const ofProject = encryptToken(KEY, 1, 'ghp_project');
    expect(decryptDefaultToken(KEY, 'github.com', ofProject)).toBeUndefined();
    expect(decryptDefaultToken(KEY, 'gitlab.com', ofProject)).toBeUndefined();
    const byDefault = encryptDefaultToken(KEY, 'github.com', 'ghp_default');
    for (const id of [1, 2, 42]) {
      expect(decryptToken(KEY, id, byDefault)).toBeUndefined();
    }
  });
});

describe('encryptConnectionToken', () => {
  it('reads back a connection key bound to its connection only', () => {
    const stored = encryptConnectionToken(KEY, 3, 'lin_api_example');
    expect(stored).toMatch(
      /^v1:[A-Za-z0-9_-]{16}:[A-Za-z0-9_-]{22}:[A-Za-z0-9_-]+$/,
    );
    expect(stored).not.toContain('lin_api_example');
    expect(decryptConnectionToken(KEY, 3, stored)).toBe('lin_api_example');
    expect(decryptConnectionToken(KEY, 4, stored)).toBeUndefined();
    expect(
      decryptConnectionToken(Buffer.alloc(32, 8), 3, stored),
    ).toBeUndefined();
  });

  it('refuses a connection ciphertext as a project or default token, and the other way round', () => {
    const ofConnection = encryptConnectionToken(KEY, 1, 'lin_api_example');
    expect(decryptToken(KEY, 1, ofConnection)).toBeUndefined();
    expect(
      decryptDefaultToken(KEY, 'github.com', ofConnection),
    ).toBeUndefined();
    expect(
      decryptConnectionToken(KEY, 1, encryptToken(KEY, 1, 'ghp_project')),
    ).toBeUndefined();
    expect(
      decryptConnectionToken(
        KEY,
        1,
        encryptDefaultToken(KEY, 'github.com', 'ghp_default'),
      ),
    ).toBeUndefined();
  });
});

describe('the GitHub App secrets', () => {
  it('bind the private key and the client secret each to its own context', () => {
    const key = encryptGithubAppSecret(KEY, 'key', 'pem');
    const secret = encryptGithubAppSecret(KEY, 'secret', 'shh');
    expect(decryptGithubAppSecret(KEY, 'key', key)).toBe('pem');
    expect(decryptGithubAppSecret(KEY, 'secret', secret)).toBe('shh');
    expect(decryptGithubAppSecret(KEY, 'secret', key)).toBeUndefined();
    expect(decryptGithubAppSecret(KEY, 'key', secret)).toBeUndefined();
    expect(
      decryptGithubAppSecret(
        KEY,
        'key',
        encryptDefaultToken(KEY, 'github.com', 'pem'),
      ),
    ).toBeUndefined();
    expect(
      decryptGithubAppSecret(Buffer.alloc(32, 8), 'key', key),
    ).toBeUndefined();
  });
});
