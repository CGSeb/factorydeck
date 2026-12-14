import { describe, expect, it } from 'vitest';
import { decryptSecret, encryptSecret, secretKey } from './token-cipher.ts';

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

describe('a project token', () => {
  it('stores v1:<iv>:<tag>:<ciphertext> in unpadded base64url and reads it back', () => {
    const stored = encryptSecret(
      KEY,
      { kind: 'project', projectId: 4 },
      'ghp_example',
    );
    expect(stored).toMatch(
      /^v1:[A-Za-z0-9_-]{16}:[A-Za-z0-9_-]{22}:[A-Za-z0-9_-]+$/,
    );
    expect(stored).not.toContain('ghp_example');
    expect(decryptSecret(KEY, { kind: 'project', projectId: 4 }, stored)).toBe(
      'ghp_example',
    );
  });

  it('uses a new IV for each encryption', () => {
    expect(
      encryptSecret(KEY, { kind: 'project', projectId: 4 }, 'same'),
    ).not.toBe(encryptSecret(KEY, { kind: 'project', projectId: 4 }, 'same'));
  });

  it('does not decrypt for another project, another key or a changed text', () => {
    const stored = encryptSecret(
      KEY,
      { kind: 'project', projectId: 4 },
      'ghp_example',
    );
    expect(
      decryptSecret(KEY, { kind: 'project', projectId: 5 }, stored),
    ).toBeUndefined();
    expect(
      decryptSecret(
        Buffer.alloc(32, 8),
        { kind: 'project', projectId: 4 },
        stored,
      ),
    ).toBeUndefined();
    const [version, iv, tag, ciphertext = ''] = stored.split(':');
    const changed = `${ciphertext.startsWith('A') ? 'B' : 'A'}${ciphertext.slice(1)}`;
    expect(
      decryptSecret(
        KEY,
        { kind: 'project', projectId: 4 },
        [version, iv, tag, changed].join(':'),
      ),
    ).toBeUndefined();
    for (const bad of ['', 'v2:a:b:c', 'v1:a:b', 'v1:***:b:c']) {
      expect(
        decryptSecret(KEY, { kind: 'project', projectId: 4 }, bad),
      ).toBeUndefined();
    }
  });
});

describe('a default token', () => {
  it('reads back a default token bound to its host only', () => {
    const stored = encryptSecret(
      KEY,
      { kind: 'default', host: 'github.com' },
      'ghp_default',
    );
    expect(stored).toMatch(
      /^v1:[A-Za-z0-9_-]{16}:[A-Za-z0-9_-]{22}:[A-Za-z0-9_-]+$/,
    );
    expect(stored).not.toContain('ghp_default');
    expect(
      decryptSecret(KEY, { kind: 'default', host: 'github.com' }, stored),
    ).toBe('ghp_default');
    expect(
      decryptSecret(KEY, { kind: 'default', host: 'gitlab.com' }, stored),
    ).toBeUndefined();
  });

  it('refuses a project ciphertext as a default token, and the other way round', () => {
    const ofProject = encryptSecret(
      KEY,
      { kind: 'project', projectId: 1 },
      'ghp_project',
    );
    expect(
      decryptSecret(KEY, { kind: 'default', host: 'github.com' }, ofProject),
    ).toBeUndefined();
    expect(
      decryptSecret(KEY, { kind: 'default', host: 'gitlab.com' }, ofProject),
    ).toBeUndefined();
    const byDefault = encryptSecret(
      KEY,
      { kind: 'default', host: 'github.com' },
      'ghp_default',
    );
    for (const id of [1, 2, 42]) {
      expect(
        decryptSecret(KEY, { kind: 'project', projectId: id }, byDefault),
      ).toBeUndefined();
    }
  });
});

describe('a connection token', () => {
  it('reads back a connection key bound to its connection only', () => {
    const stored = encryptSecret(
      KEY,
      { kind: 'connection', connectionId: 3 },
      'lin_api_example',
    );
    expect(stored).toMatch(
      /^v1:[A-Za-z0-9_-]{16}:[A-Za-z0-9_-]{22}:[A-Za-z0-9_-]+$/,
    );
    expect(stored).not.toContain('lin_api_example');
    expect(
      decryptSecret(KEY, { kind: 'connection', connectionId: 3 }, stored),
    ).toBe('lin_api_example');
    expect(
      decryptSecret(KEY, { kind: 'connection', connectionId: 4 }, stored),
    ).toBeUndefined();
    expect(
      decryptSecret(
        Buffer.alloc(32, 8),
        { kind: 'connection', connectionId: 3 },
        stored,
      ),
    ).toBeUndefined();
  });

  it('refuses a connection ciphertext as a project or default token, and the other way round', () => {
    const ofConnection = encryptSecret(
      KEY,
      { kind: 'connection', connectionId: 1 },
      'lin_api_example',
    );
    expect(
      decryptSecret(KEY, { kind: 'project', projectId: 1 }, ofConnection),
    ).toBeUndefined();
    expect(
      decryptSecret(KEY, { kind: 'default', host: 'github.com' }, ofConnection),
    ).toBeUndefined();
    expect(
      decryptSecret(
        KEY,
        { kind: 'connection', connectionId: 1 },
        encryptSecret(KEY, { kind: 'project', projectId: 1 }, 'ghp_project'),
      ),
    ).toBeUndefined();
    expect(
      decryptSecret(
        KEY,
        { kind: 'connection', connectionId: 1 },
        encryptSecret(
          KEY,
          { kind: 'default', host: 'github.com' },
          'ghp_default',
        ),
      ),
    ).toBeUndefined();
  });
});

describe('the GitHub App secrets', () => {
  it('bind the private key and the client secret each to its own context', () => {
    const key = encryptSecret(
      KEY,
      { kind: 'github-app', secret: 'key' },
      'pem',
    );
    const secret = encryptSecret(
      KEY,
      { kind: 'github-app', secret: 'secret' },
      'shh',
    );
    expect(decryptSecret(KEY, { kind: 'github-app', secret: 'key' }, key)).toBe(
      'pem',
    );
    expect(
      decryptSecret(KEY, { kind: 'github-app', secret: 'secret' }, secret),
    ).toBe('shh');
    expect(
      decryptSecret(KEY, { kind: 'github-app', secret: 'secret' }, key),
    ).toBeUndefined();
    expect(
      decryptSecret(KEY, { kind: 'github-app', secret: 'key' }, secret),
    ).toBeUndefined();
    expect(
      decryptSecret(
        KEY,
        { kind: 'github-app', secret: 'key' },
        encryptSecret(KEY, { kind: 'default', host: 'github.com' }, 'pem'),
      ),
    ).toBeUndefined();
    expect(
      decryptSecret(
        Buffer.alloc(32, 8),
        { kind: 'github-app', secret: 'key' },
        key,
      ),
    ).toBeUndefined();
  });
});
