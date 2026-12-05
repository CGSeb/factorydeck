// @vitest-environment happy-dom
import { cleanup, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { factoryLoaderOf, factoryResponse } from './factory-fixtures.ts';
import { APP_TITLE } from './tab-title.ts';
import {
  FEATURE_PATH,
  STALE_TITLE,
  go,
  renderApp,
} from './tab-title-fixtures.ts';

const WELCOME =
  /Add your first project|Connect your machine|Waiting for a project/;

describe('the tab title in the app', () => {
  beforeEach(() => {
    document.title = STALE_TITLE;
  });
  afterEach(() => {
    cleanup();
  });

  it('follows Overview, a feature page, Jobs and the back button', async () => {
    renderApp('/');
    await expect.poll(() => document.title).toBe('Overview · FactoryDeck');
    go(FEATURE_PATH);
    await expect
      .poll(() => document.title)
      .toBe('#52 Export button · FactoryDeck');
    go('/jobs');
    await expect.poll(() => document.title).toBe('Jobs · FactoryDeck');
    go(-1);
    await expect
      .poll(() => document.title)
      .toBe('#52 Export button · FactoryDeck');
    go('/features');
    await expect.poll(() => document.title).toBe('Features · FactoryDeck');
  });

  it('reads FactoryDeck alone on an unknown path', async () => {
    renderApp('/features');
    await expect.poll(() => document.title).toBe('Features · FactoryDeck');
    go('/nowhere');
    await expect.poll(() => document.title).toBe(APP_TITLE);
  });

  it('keeps the page title under the welcome screen, and the loading form on a detail page', async () => {
    renderApp('/features', {
      loadFactory: factoryLoaderOf(factoryResponse(false)),
    });
    await screen.findByText(WELCOME);
    expect(document.title).toBe('Features · FactoryDeck');
    go(FEATURE_PATH);
    await expect.poll(() => document.title).toBe('#52 · FactoryDeck');
    expect(screen.getByText(WELCOME)).toBeDefined();
  });

  it('goes back to FactoryDeck once the dashboard is gone', async () => {
    renderApp('/jobs');
    await expect.poll(() => document.title).toBe('Jobs · FactoryDeck');
    cleanup();
    expect(document.title).toBe(APP_TITLE);
  });

  it('reads FactoryDeck while the auth check runs, then the sign-in heading', async () => {
    document.title = APP_TITLE;
    renderApp('/features', {
      loadAuthState: () => new Promise(() => undefined),
    });
    expect(document.title).toBe(APP_TITLE);
    cleanup();
    renderApp('/features', {
      loadAuthState: () => Promise.resolve({ setup: false }),
      signIn: () => new Promise(() => undefined),
      loadMe: () => Promise.resolve({ status: 'signed-out' }),
    });
    await expect.poll(() => document.title).toBe('Sign in to FactoryDeck');
  });
});
