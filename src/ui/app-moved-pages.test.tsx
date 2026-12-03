// @vitest-environment happy-dom
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import type { ReactElement } from 'react';
import { MemoryRouter, useLocation, useNavigationType } from 'react-router';
import { afterEach, describe, expect, it } from 'vitest';
import { App } from './App.tsx';
import { loaders } from './app-fixtures.ts';
import { factoryLoaderOf, factoryResponse } from './factory-fixtures.ts';

function Address(): ReactElement {
  const { pathname, search, hash } = useLocation();
  return (
    <output aria-label="Address" data-navigation={useNavigationType()}>
      {`${pathname}${search}${hash}`}
    </output>
  );
}

function renderAt(entry: string, hasSessions = true): void {
  render(
    <MemoryRouter initialEntries={['/sessions', entry]} initialIndex={1}>
      <App
        {...loaders}
        loadFactory={factoryLoaderOf(factoryResponse(hasSessions))}
      />
      <Address />
    </MemoryRouter>,
  );
}

async function redirected(): Promise<{ address: string; navigation: string }> {
  const output = screen.getByRole('status', { name: 'Address' });
  await waitFor(() => {
    if (output.dataset['navigation'] !== 'REPLACE') throw new Error('Waiting');
  });
  return {
    address: output.textContent,
    navigation: output.dataset['navigation'] ?? '',
  };
}

describe('the moved pages', () => {
  afterEach(() => {
    cleanup();
  });

  it.each([
    ['/roles?period=30d', '/stats?period=30d'],
    [
      '/roles?project=a%20b&period=year&x=1#top',
      '/stats?project=a%20b&period=year&x=1#top',
    ],
    ['/skills?period=7d&kind=bug', '/stats/skills?period=7d&kind=bug'],
    [
      '/skills/kit%3Areview?period=all#s',
      '/stats/skills/kit%3Areview?period=all#s',
    ],
    [
      '/skills/kit:review?project=shop',
      '/stats/skills/kit:review?project=shop',
    ],
  ])('send %s to %s, replacing the entry', async (entry, target) => {
    renderAt(entry);
    expect(await redirected()).toEqual({
      address: target,
      navigation: 'REPLACE',
    });
  });

  it.each([
    ['/roles?period=30d', '/stats?period=30d'],
    ['/skills/kit%3Areview?period=7d', '/stats/skills/kit%3Areview?period=7d'],
  ])('send %s to %s under the welcome screen', async (entry, target) => {
    renderAt(entry, false);
    expect(await redirected()).toEqual({
      address: target,
      navigation: 'REPLACE',
    });
  });

  it('goes from /roles to a skill and back to the Skills view, keeping the period', async () => {
    renderAt('/roles?period=30d');
    expect((await redirected()).address).toBe('/stats?period=30d');
    const address = screen.getByRole('status', { name: 'Address' });
    const views = screen.getByRole('navigation', { name: 'Stats views' });
    fireEvent.click(within(views).getByRole('link', { name: 'Skills' }));
    const table = await screen.findByRole('table', { name: 'Skills' });
    expect(address.textContent).toBe('/stats/skills?period=30d');
    const skill = within(table).getAllByRole('link')[0];
    if (skill === undefined) throw new Error('No skill link');
    const name = skill.textContent;
    fireEvent.click(skill);
    await screen.findByRole('heading', { level: 1, name });
    expect(address.textContent).toBe(
      `/stats/skills/${encodeURIComponent(name)}?period=30d`,
    );
    fireEvent.click(screen.getByRole('link', { name: '← Skills' }));
    await screen.findByRole('table', { name: 'Skills' });
    expect(address.textContent).toBe('/stats/skills?period=30d');
  });

  it('opens the Skills view of Stats from /skills', async () => {
    renderAt('/skills?period=all');
    expect((await redirected()).address).toBe('/stats/skills?period=all');
    expect(await screen.findByRole('table', { name: 'Skills' })).toBeTruthy();
    expect(
      screen.getByRole('heading', { level: 1, name: 'Stats' }),
    ).toBeTruthy();
  });
});
