// @vitest-environment happy-dom
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import { createElement } from 'react';
import { Link } from 'react-router';
import { afterEach, describe, expect, it } from 'vitest';
import {
  defaultRemoverOf,
  defaultSaverOf,
  defaultTokensLoaderOf,
  defaultTokensView,
  githubNone,
  githubSaved,
  gitlabNone,
} from './default-tokens-fixtures.ts';
import { DefaultTokensSection } from './DefaultTokensSection.tsx';
import { memoryDataRouter } from './story-router.ts';

afterEach(cleanup);

function renderSection(): void {
  render(
    memoryDataRouter('/projects', [
      {
        path: '/projects',
        element: createElement(
          'div',
          null,
          createElement(Link, { to: '/elsewhere' }, 'Elsewhere'),
          createElement(DefaultTokensSection, {
            loadDefaultTokens: defaultTokensLoaderOf(
              defaultTokensView([githubNone, gitlabNone]),
            ),
            saveDefaultToken: defaultSaverOf({
              status: 'saved',
              token: githubSaved,
            }),
            removeDefaultToken: defaultRemoverOf({ status: 'removed' }),
          }),
        ),
      },
      {
        path: '/elsewhere',
        element: createElement('p', null, 'Elsewhere page'),
      },
    ]),
  );
}

async function typeToken(host: string): Promise<HTMLElement> {
  const block = await screen.findByRole('region', { name: host });
  const field = within(block).getByLabelText('Token');
  await waitFor(() => {
    expect(field).toHaveProperty('disabled', false);
  });
  fireEvent.change(field, { target: { value: 'glpat_example' } });
  await waitFor(() => {
    expect(beforeUnloadPrevented()).toBe(true);
  });
  return block;
}

function beforeUnloadPrevented(): boolean {
  const event = new Event('beforeunload', { cancelable: true });
  window.dispatchEvent(event);
  return event.defaultPrevented;
}

describe('the leave prompt of the default tokens', () => {
  it('asks before leaving with a typed token, and lets the person stay', async () => {
    renderSection();
    await typeToken('GitLab · gitlab.com');
    fireEvent.click(screen.getByRole('link', { name: 'Elsewhere' }));
    const dialog = await screen.findByRole('dialog', {
      name: 'Leave without saving the token?',
    });
    expect(
      within(dialog).getByText('The token you typed is not saved.'),
    ).toBeTruthy();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Stay' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.queryByText('Elsewhere page')).toBeNull();
    fireEvent.click(screen.getByRole('link', { name: 'Elsewhere' }));
    fireEvent.click(
      within(await screen.findByRole('dialog')).getByRole('button', {
        name: 'Leave',
      }),
    );
    expect(await screen.findByText('Elsewhere page')).toBeTruthy();
  });

  it("asks the browser's own prompt only while a token is typed", async () => {
    renderSection();
    await screen.findByRole('region', { name: 'GitHub · github.com' });
    expect(beforeUnloadPrevented()).toBe(false);
    const block = await typeToken('GitHub · github.com');
    expect(beforeUnloadPrevented()).toBe(true);
    fireEvent.change(within(block).getByLabelText('Token'), {
      target: { value: '' },
    });
    expect(beforeUnloadPrevented()).toBe(false);
  });

  it('lets the person leave once the typed token is saved', async () => {
    renderSection();
    const block = await typeToken('GitHub · github.com');
    fireEvent.click(within(block).getByRole('button', { name: 'Save token' }));
    await within(block).findByText('Token checked.');
    await waitFor(() => {
      expect(beforeUnloadPrevented()).toBe(false);
    });
    fireEvent.click(screen.getByRole('link', { name: 'Elsewhere' }));
    expect(await screen.findByText('Elsewhere page')).toBeTruthy();
    expect(screen.queryByRole('dialog')).toBeNull();
  });
});
