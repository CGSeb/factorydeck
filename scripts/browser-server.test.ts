import { type Browser, type Page, chromium } from 'playwright';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { BROWSER_HOST, browserEndpoint, browserUrl } from './browser-server.ts';
import { launchBrowser, openPage } from './browser.ts';
import { localOnly } from './local-only.ts';

const ENDPOINT = 'ws://127.0.0.1:3000/';

afterEach(() => {
  vi.restoreAllMocks();
});

describe('the browser server endpoint', () => {
  it.each([undefined, '', '   '])('counts the value %j as unset', (value) => {
    const env = { PLAYWRIGHT_WS_ENDPOINT: value };
    expect(browserEndpoint(env)).toBeUndefined();
    expect(localOnly(env).FACTORYDECK_HOST).toBe('127.0.0.1');
  });

  it('trims the value and has the app listen on every interface', () => {
    const env = { PLAYWRIGHT_WS_ENDPOINT: ` ${ENDPOINT} ` };
    expect(browserEndpoint(env)).toBe(ENDPOINT);
    expect(localOnly(env)).toEqual({
      FACTORYDECK_HOST: '0.0.0.0',
      FACTORYDECK_PUBLIC_URL: '',
    });
  });
});

describe('the address a page is opened at', () => {
  const env = { PLAYWRIGHT_WS_ENDPOINT: ENDPOINT };

  it.each(['127.0.0.1', 'localhost', 'LOCALHOST', '[::1]'])(
    'replaces %s with the host the browser server reaches',
    (host) => {
      expect(browserUrl(`http://${host}:4318/stats?period=all`, env)).toBe(
        `http://${BROWSER_HOST}:4318/stats?period=all`,
      );
    },
  );

  it('keeps another host', () => {
    const url = 'https://deck.example.test/stats';
    expect(browserUrl(url, env)).toBe(url);
  });

  it('keeps the address without a browser server', () => {
    const url = 'http://127.0.0.1:4318/';
    expect(browserUrl(url, {})).toBe(url);
  });
});

describe('launchBrowser', () => {
  const browser = {} as Browser;

  it('connects to the browser server of PLAYWRIGHT_WS_ENDPOINT', async () => {
    const connect = vi.spyOn(chromium, 'connect').mockResolvedValue(browser);
    const launch = vi.spyOn(chromium, 'launch');
    await expect(
      launchBrowser({ PLAYWRIGHT_WS_ENDPOINT: ENDPOINT }),
    ).resolves.toBe(browser);
    expect(connect).toHaveBeenCalledWith(ENDPOINT);
    expect(launch).not.toHaveBeenCalled();
  });

  it('names the endpoint of a browser server that does not answer', async () => {
    vi.spyOn(chromium, 'connect').mockRejectedValue(new Error('refused'));
    await expect(
      launchBrowser({ PLAYWRIGHT_WS_ENDPOINT: ENDPOINT }),
    ).rejects.toThrow(`Could not connect to the browser server at ${ENDPOINT}`);
  });

  it('launches a local Chromium without the variable', async () => {
    const connect = vi.spyOn(chromium, 'connect');
    const launch = vi.spyOn(chromium, 'launch').mockResolvedValue(browser);
    await expect(launchBrowser({})).resolves.toBe(browser);
    expect(launch).toHaveBeenCalledOnce();
    expect(connect).not.toHaveBeenCalled();
  });
});

describe('openPage', () => {
  it('signs in and loads the page at the address the browser server reaches', async () => {
    const post = vi
      .fn<(url: string) => Promise<{ ok: () => boolean }>>()
      .mockResolvedValue({ ok: () => true });
    const goto = vi
      .fn<(url: string) => Promise<null>>()
      .mockResolvedValue(null);
    const tab = { context: () => ({ request: { post } }), goto };
    await openPage(tab as unknown as Page, 'http://127.0.0.1:4318/stats', {
      PLAYWRIGHT_WS_ENDPOINT: ENDPOINT,
    });
    expect(post.mock.calls[0]?.[0]).toBe(
      `http://${BROWSER_HOST}:4318/api/auth/sign-in`,
    );
    expect(goto.mock.calls[0]?.[0]).toBe(`http://${BROWSER_HOST}:4318/stats`);
  });
});
