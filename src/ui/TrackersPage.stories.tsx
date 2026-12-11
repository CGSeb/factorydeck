import type { Meta, StoryObj } from '@storybook/react-vite';
import { memoryDataRouter } from './story-router.ts';
import { expect, fn, waitFor, within } from 'storybook/test';
import { UNREACHABLE_MESSAGE } from './overview-api.ts';
import { heldAfterFirst, nextTask, storyGate } from './story-gate.ts';
import type { TrackersView } from './trackers-api.ts';
import {
  addedConnection,
  addingTracker,
  pendingTrackers,
  someConnections,
  trackersLoaderOf,
  trackersResponse,
} from './trackers-fixtures.ts';
import {
  ADD_CONNECTION,
  NO_SECRET_KEY_MESSAGE,
  NO_TRACKER,
  TRACKERS_REFUSED,
} from './trackers-view.ts';
import { TrackersPage } from './TrackersPage.tsx';

const meta = {
  component: TrackersPage,
  args: {
    loadTrackers: trackersLoaderOf(trackersResponse(someConnections)),
    addTracker: fn(
      addingTracker({ status: 'added', connection: addedConnection }),
    ),
  },
  decorators: [
    (Story) =>
      memoryDataRouter('/trackers', [{ path: '*', element: <Story /> }]),
  ],
} satisfies Meta<typeof TrackersPage>;

export default meta;

type Story = StoryObj<typeof meta>;

function rowTexts(canvasElement: HTMLElement): string[][] {
  return [...canvasElement.querySelectorAll('[role="region"] tbody tr')].map(
    (row) => [...row.children].map((cell) => cell.textContent),
  );
}

function rowNames(canvasElement: HTMLElement): string[] {
  return rowTexts(canvasElement).map(([name]) => name ?? '');
}

export const Loading: Story = {
  args: { loadTrackers: pendingTrackers() },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(
      canvas.getByRole('heading', { level: 1, name: 'Issue trackers' }),
    ).toBeVisible();
    await expect(canvas.getByRole('status', { name: 'Loading' })).toBeVisible();
    await expect(
      canvasElement.querySelector('.fd-page-summary .fd-skeleton-text'),
    ).not.toBeNull();
    await expect(
      canvas.queryByRole('button', { name: ADD_CONNECTION }),
    ).toBeNull();
  },
};

export const Empty: Story = {
  args: { loadTrackers: trackersLoaderOf(trackersResponse([])) },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(await canvas.findByText(NO_TRACKER)).toBeVisible();
    await expect(canvas.getByText('No connection')).toBeVisible();
    await expect(canvas.queryByRole('table')).toBeNull();
    await expect(
      canvas.getByRole('button', { name: ADD_CONNECTION }),
    ).toBeEnabled();
  },
};

export const TwoConnections: Story = {
  name: 'Two connections, one key set by a removed account',
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const table = await canvas.findByRole('table', { name: 'Issue trackers' });
    await expect(canvas.getByText('2 connections')).toBeVisible();
    await expect(
      within(table)
        .getAllByRole('columnheader')
        .map((cell) => cell.textContent),
    ).toEqual(['Name', 'Kind', 'Site', 'Default team or project', 'Key']);
    await expect(rowTexts(canvasElement)).toEqual([
      ['acme', 'Linear', 'acme', 'ENG', 'Key set on 3 Feb 2026 by Ada'],
      [
        'Support desk',
        'Linear',
        'example',
        'OPS',
        'Key set on 15 Jan 2026 by a removed account',
      ],
    ]);
    await expect(within(table).queryByRole('link')).toBeNull();
    const date = within(table).getByText('3 Feb 2026');
    await expect(date).toHaveAttribute('datetime', '2026-02-03T09:00:00Z');
    await expect(date).toHaveAttribute('title');
    await expect(canvas.queryByText(NO_SECRET_KEY_MESSAGE)).toBeNull();
  },
};

export const OneConnection: Story = {
  args: {
    loadTrackers: trackersLoaderOf(trackersResponse([addedConnection])),
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findByRole('table', { name: 'Issue trackers' });
    await expect(canvas.getByText('1 connection')).toBeVisible();
  },
};

export const NoSecretKey: Story = {
  args: {
    loadTrackers: trackersLoaderOf(trackersResponse(someConnections, false)),
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(await canvas.findByText(NO_SECRET_KEY_MESSAGE)).toBeVisible();
    const add = canvas.getByRole('button', { name: ADD_CONNECTION });
    await expect(add).toBeDisabled();
    await expect(add).toHaveAccessibleDescription(NO_SECRET_KEY_MESSAGE);
    await expect(
      canvas.getByRole('table', { name: 'Issue trackers' }),
    ).toBeVisible();
  },
};

export const DatabaseUnreachable: Story = {
  args: {
    loadTrackers: trackersLoaderOf({
      status: 'unreachable',
      refreshSeconds: 10,
    }),
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(await canvas.findByText(UNREACHABLE_MESSAGE)).toBeVisible();
    await expect(canvas.queryByRole('table')).toBeNull();
    await expect(
      canvas.queryByRole('button', { name: ADD_CONNECTION }),
    ).toBeNull();
  },
};

export const DeveloperRefused: Story = {
  args: {
    loadTrackers: trackersLoaderOf({ status: 'refused', refreshSeconds: 10 }),
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(await canvas.findByText(TRACKERS_REFUSED)).toBeVisible();
    await expect(canvas.queryByRole('table')).toBeNull();
    await expect(
      canvas.queryByRole('button', { name: ADD_CONNECTION }),
    ).toBeNull();
  },
};

const keptGate = storyGate();

export const FailedRefreshKeepsTheList: Story = {
  name: 'A 401 or network error keeps the last list',
  args: {
    loadTrackers: fn(
      heldAfterFirst(keptGate, (call): TrackersView | undefined =>
        call === 1
          ? { ...trackersResponse(someConnections), refreshSeconds: 0 }
          : undefined,
      ),
    ),
  },
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    await canvas.findByRole('table', { name: 'Issue trackers' });
    await waitFor(() => expect(args.loadTrackers).toHaveBeenCalledTimes(2));
    keptGate.open();
    await nextTask();
    await expect(rowNames(canvasElement)).toEqual(['acme', 'Support desk']);
    await expect(canvas.getByText('2 connections')).toBeVisible();
  },
};
