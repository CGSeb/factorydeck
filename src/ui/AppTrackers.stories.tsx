import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, waitFor, within } from 'storybook/test';
import { App } from './App.tsx';
import { loaders } from './app-fixtures.ts';
import type { LoadMe, MeResult } from './auth-api.ts';
import { withStoredFold } from './components/sidebar-stories.ts';
import { factoryLoaderOf, factoryResponse } from './factory-fixtures.ts';
import {
  projectsLoaderOf,
  projectsResponse,
} from './projects-list-fixtures.ts';
import { memoryDataRouter } from './story-router.ts';
import { nextTask } from './story-gate.ts';
import { aloneManager, teamLoaderOf, teamResponse } from './team-fixtures.ts';
import {
  someConnections,
  trackersLoaderOf,
  trackersResponse,
} from './trackers-fixtures.ts';
import { TRACKERS_REFUSED } from './trackers-view.ts';

const TRACKERS = 'Issue trackers';

const meta = {
  component: App,
  args: {
    ...loaders,
    loadTeam: teamLoaderOf(teamResponse(aloneManager)),
    loadProjects: projectsLoaderOf(projectsResponse([])),
    loadTrackers: trackersLoaderOf(trackersResponse(someConnections)),
  },
  decorators: [
    (Story, { parameters }) =>
      memoryDataRouter(
        typeof parameters['path'] === 'string' ? parameters['path'] : '/',
        [{ path: '*', element: <Story /> }],
      ),
  ],
} satisfies Meta<typeof App>;

export default meta;

type Story = StoryObj<typeof meta>;

function meAs(role: 'manager' | 'dev'): LoadMe {
  return () =>
    Promise.resolve({
      status: 'account',
      account: { id: 1, email: 'ada@example.test', name: 'Ada', role },
    });
}

const never: LoadMe = () => new Promise<MeResult>(() => undefined);

function linkNames(canvasElement: HTMLElement): string[] {
  const navigation = within(canvasElement).getByRole('navigation');
  return within(navigation)
    .getAllByRole('link')
    .map((link) => link.textContent);
}

export const ManagerSeesTheTrackersLink: Story = {
  name: 'Manager: Issue trackers follows Projects and opens /trackers',
  args: { loadMe: meAs('manager') },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const link = await canvas.findByRole('link', { name: TRACKERS });
    await expect(link).toHaveAttribute('href', '/trackers');
    await expect(link.querySelector('[data-icon="ticket"]')).not.toBeNull();
    await expect(linkNames(canvasElement).slice(-3)).toEqual([
      'Team',
      'Projects',
      TRACKERS,
    ]);
  },
};

export const TrackersPageForAManager: Story = {
  parameters: { path: '/trackers' },
  args: { loadMe: meAs('manager') },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findByRole('table', { name: TRACKERS });
    await expect(
      canvas.getByRole('heading', { level: 1, name: TRACKERS }),
    ).toBeVisible();
    await waitFor(() =>
      expect(canvas.getByRole('link', { name: TRACKERS })).toHaveAttribute(
        'aria-current',
        'page',
      ),
    );
    await expect(
      canvas.getByRole('link', { name: 'Projects' }),
    ).not.toHaveAttribute('aria-current');
  },
};

export const FoldedTooltip: Story = {
  name: 'Folded: the link tooltip reads Issue trackers',
  args: { loadMe: meAs('manager') },
  decorators: [withStoredFold('collapsed')],
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const link = await canvas.findByRole('link', { name: TRACKERS });
    link.focus();
    await waitFor(() =>
      expect(canvasElement.querySelector('.fd-sidebar-tip')).toHaveTextContent(
        TRACKERS,
      ),
    );
  },
};

export const NoTrackersLinkWhileMeLoads: Story = {
  args: { loadMe: never },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findByRole('link', { name: 'Sessions' });
    await expect(canvas.queryByRole('link', { name: TRACKERS })).toBeNull();
  },
};

export const TrackersPageForADev: Story = {
  name: 'Dev: no link, and /trackers is refused',
  parameters: { path: '/trackers' },
  args: {
    loadMe: meAs('dev'),
    loadTrackers: trackersLoaderOf({ status: 'refused', refreshSeconds: 10 }),
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(await canvas.findByText(TRACKERS_REFUSED)).toBeVisible();
    await nextTask();
    await expect(canvas.queryByRole('link', { name: TRACKERS })).toBeNull();
    await expect(
      canvas.queryByRole('button', { name: 'Add a connection' }),
    ).toBeNull();
  },
};

export const TrackersPageUnderTheWelcomeScreen: Story = {
  parameters: { path: '/trackers' },
  args: {
    loadMe: meAs('manager'),
    loadFactory: factoryLoaderOf(factoryResponse(false)),
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findByRole('table', { name: TRACKERS });
    await expect(canvas.queryByText('No project yet')).toBeNull();
  },
};
