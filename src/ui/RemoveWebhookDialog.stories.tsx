import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, userEvent, within } from 'storybook/test';
import { SERVER_UNREACHABLE } from './auth-api.ts';
import { RemoveWebhookDialog } from './RemoveWebhookDialog.tsx';
import { REMOVE_WEBHOOK_TEXT } from './webhooks-view.ts';

const meta = {
  component: RemoveWebhookDialog,
  args: {
    name: 'Team channel',
    removing: false,
    message: undefined,
    onCancel: fn(),
    onConfirm: fn(),
  },
} satisfies Meta<typeof RemoveWebhookDialog>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Idle: Story = {
  name: 'Asks to remove the webhook, Cancel first',
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    const dialog = canvas.getByRole('dialog', {
      name: 'Remove Team channel?',
    });
    await expect(dialog).toHaveAccessibleDescription(REMOVE_WEBHOOK_TEXT);
    await expect(canvas.getByRole('button', { name: 'Cancel' })).toHaveFocus();
    const remove = canvas.getByRole('button', { name: 'Remove' });
    await expect(remove).toHaveAttribute('data-danger', 'true');
    await userEvent.click(remove);
    await expect(args.onConfirm).toHaveBeenCalledTimes(1);
    await userEvent.keyboard('{Escape}');
    await expect(args.onCancel).toHaveBeenCalledTimes(1);
  },
};

export const Removing: Story = {
  name: 'Removing…: the button is disabled',
  args: { removing: true },
  play: async ({ canvasElement }) => {
    const button = within(canvasElement).getByRole('button', {
      name: 'Removing…',
    });
    await expect(button).toBeDisabled();
  },
};

export const Failed: Story = {
  name: 'Failure: the message in the dialog',
  args: { message: SERVER_UNREACHABLE },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole('alert')).toHaveTextContent(
      SERVER_UNREACHABLE,
    );
    await expect(canvas.getByRole('button', { name: 'Remove' })).toBeEnabled();
  },
};
