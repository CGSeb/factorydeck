import { join } from 'node:path';
import react from '@vitejs/plugin-react';
import type { InlineConfig } from 'vite';
import { UI_DIST_DIR } from '../src/server/paths.ts';
import { BROWSER_HOST, browserEndpoint, listenHost } from './browser-server.ts';

const API_HOST = '127.0.0.1';
const UI_ROOT = join(import.meta.dirname, '..', 'src', 'ui');

/** Port of the Vite dev server. */
export const DEV_UI_PORT = 5173;

/** Vite configuration of the UI build. */
export function uiBuildConfig(): InlineConfig {
  return {
    configFile: false,
    root: UI_ROOT,
    plugins: [react()],
    build: { outDir: UI_DIST_DIR, emptyOutDir: true },
  };
}

/** Vite configuration of the dev server, proxying `/api` to the API on `apiPort`. */
export function uiDevConfig(apiPort: number, env = process.env): InlineConfig {
  return {
    ...uiBuildConfig(),
    server: {
      host: listenHost(env),
      ...(browserEndpoint(env) !== undefined && {
        allowedHosts: [BROWSER_HOST],
      }),
      port: DEV_UI_PORT,
      strictPort: true,
      proxy: { '/api': { target: `http://${API_HOST}:${apiPort}` } },
    },
  };
}
