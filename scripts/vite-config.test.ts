import { type Server, request } from 'node:http';
import { serve } from '@hono/node-server';
import { type ViteDevServer, createServer } from 'vite';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { type AuthHarness, authHarness } from '../src/test/auth-app.ts';
import { freePort, portOf } from '../src/test/server-process.ts';
import { BROWSER_HOST } from './browser-server.ts';
import { uiDevConfig } from './vite-config.ts';

let h: AuthHarness;
let api: Server;
let ui: ViteDevServer;
let uiOrigin: string;

beforeAll(async () => {
  h = await authHarness();
  api = await new Promise<Server>((resolve) => {
    const server = serve(
      { fetch: h.app().fetch, hostname: '127.0.0.1', port: 0 },
      () => resolve(server as Server),
    );
  });
  const config = uiDevConfig(portOf(api), {
    PLAYWRIGHT_WS_ENDPOINT: 'ws://127.0.0.1:3000/',
  });
  const port = await freePort();
  ui = await createServer({
    ...config,
    logLevel: 'silent',
    optimizeDeps: { noDiscovery: true },
    server: { ...config.server, port, watch: null },
  });
  await ui.listen();
  uiOrigin = `http://127.0.0.1:${port}`;
});

afterAll(async () => {
  await ui?.close();
  await new Promise((resolve) => api?.close(resolve));
  await h?.close();
});

describe('the dev server proxy', () => {
  it('gives a CLI login an approval URL on the origin the CLI reached', async () => {
    const response = await fetch(`${uiOrigin}/api/cli/login`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ machine: 'laptop' }),
    });
    const body = (await response.json()) as { verificationUrl: string };

    const expected = `${uiOrigin}/cli?code=`;
    expect(body.verificationUrl.slice(0, expected.length)).toBe(expected);
  });
});

function statusFor(host: string): Promise<number | undefined> {
  const { port } = new URL(uiOrigin);
  return new Promise((resolve, reject) => {
    request(
      { host: '127.0.0.1', port, path: '/api/health', headers: { host } },
      (response) => {
        response.resume();
        resolve(response.statusCode);
      },
    )
      .on('error', reject)
      .end();
  });
}

describe('the dev server and a browser server', () => {
  it('listens on every interface and serves the host the browser server uses', async () => {
    expect(ui.httpServer?.address()).toMatchObject({ address: '0.0.0.0' });
    await expect(statusFor(`${BROWSER_HOST}:5173`)).resolves.toBe(200);
    await expect(statusFor('deck.example.test')).resolves.toBe(403);
  });

  it('listens on 127.0.0.1 and allows no other host without the variable', () => {
    const { server } = uiDevConfig(4317, {});
    expect(server?.host).toBe('127.0.0.1');
    expect(server?.allowedHosts).toBeUndefined();
    expect(server?.proxy).toEqual({
      '/api': { target: 'http://127.0.0.1:4317' },
    });
  });
});
