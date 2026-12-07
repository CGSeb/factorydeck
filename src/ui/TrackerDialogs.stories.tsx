import type { Meta, StoryObj } from '@storybook/react-vite';
import type { Blocker } from 'react-router';
import { expect, fn, userEvent, within } from 'storybook/test';
import { TrackerDialogs, TrackerLeavePrompt } from './TrackerDialogs.tsx';
import {
  CONNECTION_IN_USE_MESSAGE,
  renamedConnection,
  savingTracker,
  someConnections,
} from './trackers-fixtures.ts';
import { CONNECTION_NOT_SAVED, LEAVE_CONNECTION } from './trackers-view.ts';

const [acme] = someConnections;
const connection = acme ?? renamedConnection;

const meta = {
  component: TrackerDialogs,
  args: {
    open: undefined,
    secretKey: true,
    sources: {
      saveTracker: savingTracker({
        status: 'saved',
        connection: renamedConnection,
      }),
    },
    during: (run) => run(),
    trackers: { added: fn(), edited: fn(), removed: fn() },
    removal: {
      removal: undefined,
      cancel: fn(),
      confirm: fn(() => Promise.resolve()),
    },
    paused: false,
    onChanged: fn(),
    onClose: fn(),
  },
} satisfies Meta<typeof TrackerDialogs>;

export default meta;

type Story = StoryObj<typeof meta>;

export const EditOpen: Story = {
  name: 'The edit dialog of a connection',
  args: { open: { kind: 'edit', connection } },
  play: async ({ canvasElement }) => {
    await expect(
      within(canvasElement).getByRole('dialog', { name: 'Edit acme' }),
    ).toBeVisible();
  },
};

export const RemovalRefused: Story = {
  name: 'The remove confirmation, refused',
  args: {
    removal: {
      removal: {
        connection,
        removing: false,
        message: CONNECTION_IN_USE_MESSAGE,
      },
      cancel: fn(),
      confirm: fn(() => Promise.resolve()),
    },
  },
  play: async ({ canvasElement }) => {
    await expect(
      within(canvasElement).getByText(CONNECTION_IN_USE_MESSAGE),
    ).toBeVisible();
  },
};

function blocked(): Blocker {
  return {
    state: 'blocked',
    reset: fn(),
    proceed: fn(),
    location: {
      pathname: '/elsewhere',
      search: '',
      hash: '',
      state: null,
      key: 'elsewhere',
    },
  };
}

const prompt = blocked();

export const LeavePrompt: StoryObj<typeof TrackerLeavePrompt> = {
  name: 'The leave prompt',
  render: () => <TrackerLeavePrompt blocker={prompt} />,
  play: async ({ canvasElement }) => {
    const dialog = within(canvasElement).getByRole('dialog', {
      name: LEAVE_CONNECTION,
    });
    await expect(dialog).toHaveAccessibleDescription(CONNECTION_NOT_SAVED);
    await userEvent.click(
      within(dialog).getByRole('button', { name: 'Leave' }),
    );
    await expect(prompt.proceed).toHaveBeenCalledTimes(1);
  },
};
