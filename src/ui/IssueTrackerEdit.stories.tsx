import type { Meta, StoryObj } from '@storybook/react-vite';
import { createRef } from 'react';
import { expect, fn, userEvent, within } from 'storybook/test';
import { IssueTrackerEdit } from './IssueTrackerEdit.tsx';
import {
  gitHostTracker,
  linearFactory,
  linearTracker,
} from './project-tracker-fixtures.ts';
import { someConnections, trackersResponse } from './trackers-fixtures.ts';

const meta = {
  component: IssueTrackerEdit,
  args: {
    tracker: gitHostTracker(linearFactory),
    trackers: trackersResponse(someConnections),
    opener: createRef<HTMLButtonElement>(),
    onOpen: fn(),
  },
} satisfies Meta<typeof IssueTrackerEdit>;

export default meta;

type Story = StoryObj<typeof meta>;

const SECRET_KEY =
  'FactoryDeck needs FACTORYDECK_SECRET_KEY to keep tracker keys.';
const COLLECT = 'Collect the project once before choosing its tracker.';

export const FromGitHost: Story = {
  name: 'Git host as tracker: « Use a tracker connection »',
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    await userEvent.click(
      canvas.getByRole('button', { name: 'Use a tracker connection' }),
    );
    await expect(args.onOpen).toHaveBeenCalledOnce();
  },
};

export const WithConnection: Story = {
  name: 'A connection as tracker: « Edit »',
  args: { tracker: linearTracker() },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole('button', { name: 'Edit' })).toBeEnabled();
  },
};

export const NoConnection: Story = {
  name: 'No connection on the instance: a link to add one',
  args: { trackers: trackersResponse([]) },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(
      canvas.getByText('No issue tracker connection yet.', { exact: false }),
    ).toBeVisible();
    await expect(canvas.getByRole('link', { name: 'Add one' })).toHaveAttribute(
      'href',
      '/trackers',
    );
    await expect(
      canvas.queryByRole('button', { name: 'Use a tracker connection' }),
    ).toBeNull();
  },
};

export const NoSecretKey: Story = {
  name: 'No secret key: the button is disabled and says why',
  args: { trackers: trackersResponse(someConnections, false) },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const button = canvas.getByRole('button', {
      name: 'Use a tracker connection',
    });
    await expect(button).toBeDisabled();
    await expect(button).toHaveAccessibleDescription(SECRET_KEY);
    await expect(canvas.getByText(SECRET_KEY)).toBeVisible();
  },
};

export const NotCollected: Story = {
  name: 'factory: null: the button is disabled until a collection',
  args: { tracker: linearTracker({ factory: null }) },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const button = canvas.getByRole('button', { name: 'Edit' });
    await expect(button).toBeDisabled();
    await expect(button).toHaveAccessibleDescription(COLLECT);
  },
};

export const ConnectionsLoading: Story = {
  name: 'Connections not read yet: the button waits, disabled',
  args: { trackers: undefined },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(
      canvas.getByRole('button', { name: 'Use a tracker connection' }),
    ).toBeDisabled();
  },
};
