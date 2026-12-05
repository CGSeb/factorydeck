// @vitest-environment happy-dom
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
} from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { App } from './App.tsx';
import { loaders } from './app-fixtures.ts';
import type { LoadMe, MeResult } from './auth-api.ts';
import { aloneManager, teamLoaderOf, teamResponse } from './team-fixtures.ts';

function renderApp(loadMe: LoadMe): void {
  render(
    <MemoryRouter initialEntries={['/']}>
      <App
        {...loaders}
        loadTeam={teamLoaderOf(teamResponse(aloneManager))}
        loadMe={loadMe}
        signOut={() => Promise.resolve({ status: 'signed-out' })}
      />
    </MemoryRouter>,
  );
}

async function settle(): Promise<void> {
  await act(async () => {
    await new Promise((resolve) => {
      // real-time-ok: lets the fetches and renders the test started settle; no event marks the end of that work
      setTimeout(resolve, 20);
    });
  });
}

describe('the Team link', () => {
  afterEach(() => {
    cleanup();
  });

  it('comes from the one me read the account menu uses', async () => {
    const loadMe = vi.fn<LoadMe>(() =>
      Promise.resolve({
        status: 'account',
        account: {
          id: 1,
          email: 'ada@example.test',
          name: 'Ada',
          role: 'manager',
        },
      }),
    );
    renderApp(loadMe);
    const link = await screen.findByRole('link', { name: 'Team' });
    fireEvent.click(link);
    await screen.findByRole('table', { name: 'Team' });
    await settle();
    expect(loadMe).toHaveBeenCalledTimes(1);
  });

  it('comes from the me read after a sign-in, with no other read', async () => {
    const ada = {
      id: 1,
      email: 'ada@example.test',
      name: 'Ada',
      role: 'manager',
    } as const;
    const loadMe = vi.fn<LoadMe>();
    loadMe.mockResolvedValueOnce({ status: 'signed-out' });
    loadMe.mockResolvedValue({ status: 'account', account: ada });
    render(
      <MemoryRouter initialEntries={['/']}>
        <App
          {...loaders}
          loadTeam={teamLoaderOf(teamResponse(aloneManager))}
          loadAuthState={() => Promise.resolve({ setup: false })}
          loadMe={loadMe}
          signIn={() => Promise.resolve({ status: 'signed-in', account: ada })}
          signOut={() => Promise.resolve({ status: 'signed-out' })}
        />
      </MemoryRouter>,
    );
    const email = await screen.findByLabelText('Email');
    fireEvent.change(email, { target: { value: ada.email } });
    fireEvent.change(screen.getByLabelText('Password'), {
      target: { value: 'a long passphrase' },
    });
    fireEvent.submit(email.closest('form') ?? email);
    await screen.findByRole('link', { name: 'Team' });
    await settle();
    expect(loadMe).toHaveBeenCalledTimes(2);
  });

  it.each<[string, MeResult]>([
    ['signed out (401)', { status: 'signed-out' }],
    [
      'unreachable (503 or no answer)',
      { status: 'unreachable', message: 'Could not reach the server' },
    ],
  ])('is absent when me answers %s', async (_, result) => {
    renderApp(() => Promise.resolve(result));
    await screen.findByRole('link', { name: 'Sessions' });
    await settle();
    expect(screen.queryByRole('link', { name: 'Team' })).toBeNull();
  });
});
