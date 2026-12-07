import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, userEvent, waitFor, within } from 'storybook/test';
import { DATABASE_UNREACHABLE } from './auth-api.ts';
import { RemoveTrackerDialog } from './RemoveTrackerDialog.tsx';
import { CONNECTION_IN_USE_MESSAGE } from './trackers-fixtures.ts';
import { CANCEL, REMOVE, REMOVE_TEXT, REMOVING } from './trackers-view.ts';

const meta = {
  component: RemoveTrackerDialog,
  args: {
    name: 'acme',
    removing: false,
    message: undefined,
    onCancel: fn(),
    onConfirm: fn(),
  },
} satisfies Meta<typeof RemoveTrackerDialog>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Confirmation: Story = {
  name: 'Remove: the confirmation, Cancel with the focus',
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    const dialog = canvas.getByRole('dialog', {
      name: 'Remove the connection acme?',
    });
    await expect(dialog).toHaveAccessibleDescription(REMOVE_TEXT);
    await waitFor(() =>
      expect(canvas.getByRole('button', { name: CANCEL })).toHaveFocus(),
    );
    const remove = canvas.getByRole('button', { name: REMOVE });
    await expect(remove).toHaveAttribute('data-danger', 'true');
    await userEvent.click(remove);
    await expect(args.onConfirm).toHaveBeenCalledTimes(1);
    await userEvent.keyboard('{Escape}');
    await expect(args.onCancel).toHaveBeenCalledTimes(1);
  },
};

export const Removing: Story = {
  name: 'Remove: Removing… while it runs',
  args: { removing: true },
  play: async ({ canvasElement }) => {
    await expect(
      within(canvasElement).getByRole('button', { name: REMOVING }),
    ).toBeDisabled();
  },
};

export const InUse: Story = {
  name: 'Remove: CONNECTION_IN_USE refused',
  args: { message: CONNECTION_IN_USE_MESSAGE },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole('alert')).toHaveTextContent(
      CONNECTION_IN_USE_MESSAGE,
    );
    await expect(canvas.getByRole('button', { name: REMOVE })).toBeEnabled();
  },
};

export const DatabaseDown: Story = {
  name: 'Remove: the database does not answer',
  args: { message: DATABASE_UNREACHABLE },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByRole('alert')).toHaveTextContent(
      DATABASE_UNREACHABLE,
    );
  },
};
