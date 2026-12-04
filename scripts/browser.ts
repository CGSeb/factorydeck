import { type Browser, type Page, chromium } from 'playwright';
import { DEMO_EMAIL, DEMO_PASSWORD } from '../src/demo/account.ts';
import { browserEndpoint, browserUrl } from './browser-server.ts';

const LOAD_TIMEOUT_MS = 30_000;

export async function launchBrowser(env = process.env): Promise<Browser> {
  const endpoint = browserEndpoint(env);
  if (endpoint !== undefined) {
    return chromium.connect(endpoint).catch((error: unknown) => {
      throw new Error(
        `Could not connect to the browser server at ${endpoint} (PLAYWRIGHT_WS_ENDPOINT).`,
        { cause: error },
      );
    });
  }
  return chromium.launch().catch((error: unknown) => {
    throw new Error(
      'Could not start headless Chromium. Install it once with `pnpm exec playwright install --with-deps chromium-headless-shell` (asks for sudo for the system libraries).',
      { cause: error },
    );
  });
}

async function signIn(tab: Page, url: string): Promise<void> {
  const signInUrl = new URL('/api/auth/sign-in', url).toString();
  let response;
  try {
    response = await tab.context().request.post(signInUrl, {
      data: { email: DEMO_EMAIL, password: DEMO_PASSWORD },
    });
  } catch (error) {
    throw new Error(
      `Could not load ${url}: is the server running (pnpm demo --port <n>)?`,
      { cause: error },
    );
  }
  if (!response.ok()) {
    throw new Error(
      `Could not sign in as ${DEMO_EMAIL} on ${signInUrl} (${String(response.status())}): is it a server started by pnpm demo?`,
    );
  }
}

export async function openPage(
  tab: Page,
  url: string,
  env = process.env,
): Promise<void> {
  const address = browserUrl(url, env);
  await signIn(tab, address);
  let response;
  try {
    response = await tab.goto(address, {
      waitUntil: 'networkidle',
      timeout: LOAD_TIMEOUT_MS,
    });
  } catch (error) {
    throw new Error(
      `Could not load ${address}: is the server running (pnpm demo --port <n>)?`,
      { cause: error },
    );
  }
  if (response !== null && !response.ok()) {
    throw new Error(`${address} answered ${String(response.status())}`);
  }
}
