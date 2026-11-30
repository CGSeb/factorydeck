import type { Server } from 'node:http';
import { serve } from '@hono/node-server';
import { type ViteDevServer, createServer } from 'vite';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { type AuthHarness, authHarness } from '../src/test/auth-app.ts';
import { freePort, portOf } from '../src/test/server-process.ts';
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
  const config = uiDevConfig(portOf(api));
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
