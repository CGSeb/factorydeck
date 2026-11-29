import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { type AuthHarness, PASSWORD, authHarness } from '../test/auth-app.ts';

let h: AuthHarness;

beforeEach(async () => {
  h = await authHarness();
  await h.addAccount('ada@example.test');
});

afterEach(async () => {
  await h.close();
});

function signInAt(
  url: string,
  headers: Record<string, string> = {},
): Promise<Response> {
  return Promise.resolve(
    h.app().request(url, {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...headers },
      body: JSON.stringify({ email: 'ada@example.test', password: PASSWORD }),
    }),
  );
}

function startLogin(headers: Record<string, string>): Promise<Response> {
  return Promise.resolve(
    h.app().request('http://127.0.0.1:4317/api/cli/login', {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...headers },
      body: JSON.stringify({ machine: 'laptop' }),
    }),
  );
}

const SECURE = /; Secure(;|$)/;

describe('the session cookie with a public URL', () => {
  it.each([
    [undefined, 'http', false],
    [undefined, 'https', true],
    ['http://deck.example.test', 'http', false],
    ['http://deck.example.test', 'https', true],
    ['https://deck.example.test', 'http', true],
    ['https://deck.example.test', 'https', true],
  ])(
    'with public URL %s over %s, Secure is %s',
    async (publicUrl, scheme, secure) => {
      h.publicUrl = publicUrl;
      const response = await signInAt(
        `${scheme}://127.0.0.1:4317/api/auth/sign-in`,
      );
      expect(response.status).toBe(200);
      const cookie = response.headers.get('set-cookie') ?? '';
      expect(cookie).toMatch(/^factorydeck_session=/);
      expect(SECURE.test(cookie)).toBe(secure);
    },
  );

  it('is Secure behind an https proxy with an http public URL', async () => {
    h.publicUrl = 'http://deck.example.test';
    const response = await signInAt('http://127.0.0.1:4317/api/auth/sign-in', {
      'x-forwarded-proto': 'https',
    });
    expect(response.headers.get('set-cookie')).toMatch(SECURE);
  });

  it('clears the cookie with the same Secure flag on sign-out', async () => {
    h.publicUrl = 'https://deck.example.test';
    const signedIn = await signInAt('http://127.0.0.1:4317/api/auth/sign-in');
    const token = /^factorydeck_session=([^;]*);/.exec(
      signedIn.headers.get('set-cookie') ?? '',
    )?.[1];
    const response = await h
      .app()
      .request('http://127.0.0.1:4317/api/auth/sign-out', {
        method: 'POST',
        headers: { cookie: `factorydeck_session=${token ?? ''}` },
      });
    expect(response.status).toBe(204);
    expect(response.headers.get('set-cookie')).toMatch(SECURE);
  });
});

describe('the CLI verification URL with a public URL', () => {
  it('uses the public URL whatever the Host of the request', async () => {
    h.publicUrl = 'https://deck.example.test';
    for (const headers of [
      { host: 'internal.example.test:4317' },
      { host: '10.0.0.5:4317', 'x-forwarded-proto': 'http' },
      {},
    ]) {
      const response = await startLogin(headers);
      expect(response.status).toBe(200);
      const body = (await response.json()) as { verificationUrl: string };
      expect(body.verificationUrl).toMatch(
        /^https:\/\/deck\.example\.test\/cli\?code=[A-Z2-9]{4}-[A-Z2-9]{4}$/,
      );
    }
  });

  it('keeps the Host of the request without a public URL', async () => {
    const response = await startLogin({ host: 'internal.example.test:4317' });
    const body = (await response.json()) as { verificationUrl: string };
    expect(body.verificationUrl).toMatch(
      /^http:\/\/internal\.example\.test:4317\/cli\?code=[A-Z2-9]{4}-[A-Z2-9]{4}$/,
    );
  });

  it('serves a request whose Host differs from the public URL', async () => {
    h.publicUrl = 'https://deck.example.test';
    const response = await h.app().request('http://127.0.0.1:4317/api/health', {
      headers: { host: '127.0.0.1:4317' },
    });
    expect(response.status).toBe(200);
  });
});
