import { generateKeyPairSync, verify } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { APP_PEM, APP_PUBLIC_KEY } from '../test/github-app.ts';
import { appJwt } from './jwt.ts';
import { MAX_STATES, STATE_LIFETIME_MS, manifestStates } from './states.ts';

function decoded(part: string | undefined): unknown {
  return JSON.parse(Buffer.from(part ?? '', 'base64url').toString('utf8'));
}

describe('appJwt', () => {
  const at = new Date('2026-03-12T10:00:00.500Z');
  const seconds = Date.parse('2026-03-12T10:00:00.000Z') / 1000;

  it('is an RS256 JWT of the app, issued 60 s before now, expiring 9 minutes after', () => {
    const [header, payload, signature] = appJwt(42, APP_PEM, at).split('.');
    expect(decoded(header)).toEqual({ alg: 'RS256', typ: 'JWT' });
    expect(decoded(payload)).toEqual({
      iat: seconds - 60,
      exp: seconds + 540,
      iss: 42,
    });
    expect(
      verify(
        'sha256',
        Buffer.from(`${header ?? ''}.${payload ?? ''}`),
        APP_PUBLIC_KEY,
        Buffer.from(signature ?? '', 'base64url'),
      ),
    ).toBe(true);
  });

  it('does not verify with another key', () => {
    const other = generateKeyPairSync('rsa', { modulusLength: 2048 });
    const [header, payload, signature] = appJwt(42, APP_PEM, at).split('.');
    expect(
      verify(
        'sha256',
        Buffer.from(`${header ?? ''}.${payload ?? ''}`),
        other.publicKey,
        Buffer.from(signature ?? '', 'base64url'),
      ),
    ).toBe(false);
  });

  it('throws on a private key that is not one', () => {
    expect(() => appJwt(42, 'not a key', at)).toThrow('DECODER routines');
  });
});

describe('manifestStates', () => {
  it('makes 32 random bytes in base64url, each used once', () => {
    let now = 0;
    const states = manifestStates(() => now);
    const first = states.create(7);
    const second = states.create(7);
    expect(first).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(second).not.toBe(first);
    now = 1000;
    expect(states.take(second)).toEqual({ accountId: 7, at: 0 });
    expect(states.take(second)).toBeUndefined();
    expect(states.take(first)).toEqual({ accountId: 7, at: 0 });
    expect(states.take(undefined)).toBeUndefined();
    expect(states.take('unknown')).toBeUndefined();
  });

  it('keeps a state 60 minutes, and drops it once used even when expired', () => {
    let now = 0;
    const states = manifestStates(() => now);
    const kept = states.create(1);
    const late = states.create(1);
    now = STATE_LIFETIME_MS;
    expect(states.take(kept)).toEqual({ accountId: 1, at: 0 });
    now = STATE_LIFETIME_MS + 1;
    expect(states.take(late)).toBeUndefined();
  });

  it('keeps at most 100 states, dropping the oldest', () => {
    const states = manifestStates(() => 0);
    const made = Array.from({ length: MAX_STATES + 1 }, (_, i) =>
      states.create(i),
    );
    expect(states.take(made[0])).toBeUndefined();
    expect(states.take(made[1])).toEqual({ accountId: 1, at: 0 });
    expect(states.take(made[MAX_STATES])).toEqual({
      accountId: MAX_STATES,
      at: 0,
    });
  });
});
