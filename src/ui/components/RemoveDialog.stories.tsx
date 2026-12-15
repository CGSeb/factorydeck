import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, userEvent, waitFor, within } from 'storybook/test';
import { DATABASE_UNREACHABLE, SERVER_UNREACHABLE } from '../auth-api.ts';
import { removeMessage, removeText } from '../projects-view.ts';
import { CONNECTION_IN_USE_MESSAGE } from '../trackers-fixtures.ts';
import { REMOVE_TEXT, removeTitle } from '../trackers-view.ts';
import { REMOVE_WEBHOOK_TEXT } from '../webhooks-view.ts';
import { RemoveDialog } from './RemoveDialog.tsx';

const meta = {
  component: RemoveDialog,
  args: {
    title: 'Remove Billing?',
    text: removeText(12),
    removing: false,
    message: undefined,
    onCancel: fn(),
    onConfirm: fn(),
  },
} satisfies Meta<typeof RemoveDialog>;

export default meta;

type Story = StoryObj<typeof meta>;

function backdropOf(canvasElement: HTMLElement): HTMLElement {
  const backdrop = canvasElement.querySelector('.fd-dialog-backdrop');
  if (!(backdrop instanceof HTMLElement)) throw new Error('No backdrop');
  return backdrop;
}

export const ProjectWithSessions: Story = {
  name: 'Project: the confirmation, Cancel with the focus',
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    const dialog = canvas.getByRole('dialog', { name: 'Remove Billing?' });
    await expect(dialog).toHaveAccessibleDescription(
      'Its 12 sessions and every figure from them are deleted. A developer who works in this repository again makes it reappear under Remotes not added yet.',
    );
    await expect(canvas.getByRole('button', { name: 'Cancel' })).toHaveFocus();
    await userEvent.tab();
    await expect(canvas.getByRole('button', { name: 'Remove' })).toHaveFocus();
    await expect(
      canvas.getByRole('button', { name: 'Remove' }),
    ).toHaveAttribute('data-danger', 'true');
    await userEvent.keyboard('{Escape}');
    await expect(args.onCancel).toHaveBeenCalledTimes(1);
    await userEvent.click(canvas.getByRole('button', { name: 'Cancel' }));
    await expect(args.onCancel).toHaveBeenCalledTimes(2);
    await userEvent.click(backdropOf(canvasElement));
    await expect(args.onCancel).toHaveBeenCalledTimes(3);
    await userEvent.click(canvas.getByRole('button', { name: 'Remove' }));
    await expect(args.onConfirm).toHaveBeenCalledTimes(1);
  },
};

export const ProjectOneSession: Story = {
  name: 'Project: one session',
  args: { text: removeText(1) },
  play: async ({ canvasElement }) => {
    await expect(
      within(canvasElement).getByRole('dialog'),
    ).toHaveAccessibleDescription(
      'Its 1 session and every figure from them are deleted. A developer who works in this repository again makes it reappear under Remotes not added yet.',
    );
  },
};

export const ProjectNoSessions: Story = {
  name: 'Project: no sessions',
  args: { text: removeText(0) },
  play: async ({ canvasElement }) => {
    await expect(
      within(canvasElement).getByRole('dialog'),
    ).toHaveAccessibleDescription(
      'It has no sessions. A developer who works in this repository again makes it reappear under Remotes not added yet.',
    );
  },
};

export const Removing: Story = {
  name: 'Removing…: the button is disabled',
  args: { removing: true },
  play: async ({ canvasElement }) => {
    await expect(
      within(canvasElement).getByRole('button', { name: 'Removing…' }),
    ).toBeDisabled();
  },
};

export const ProjectFailed: Story = {
  name: 'Project: the removal failed',
  args: { message: removeMessage('failed', 'Billing') },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByRole('alert')).toHaveTextContent(
      'Could not remove Billing. Try again.',
    );
  },
};

export const ProjectNotFound: Story = {
  name: 'Project: no longer there',
  args: { message: removeMessage('not-found', 'Billing') },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByRole('alert')).toHaveTextContent(
      'Billing is no longer in FactoryDeck.',
    );
  },
};

export const Tracker: Story = {
  name: 'Tracker: the confirmation, Cancel with the focus',
  args: { title: removeTitle('acme'), text: REMOVE_TEXT },
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    const dialog = canvas.getByRole('dialog', {
      name: 'Remove the connection acme?',
    });
    await expect(dialog).toHaveAccessibleDescription(REMOVE_TEXT);
    await waitFor(() =>
      expect(canvas.getByRole('button', { name: 'Cancel' })).toHaveFocus(),
    );
    await userEvent.click(canvas.getByRole('button', { name: 'Remove' }));
    await expect(args.onConfirm).toHaveBeenCalledTimes(1);
  },
};

export const TrackerInUse: Story = {
  name: 'Tracker: CONNECTION_IN_USE refused',
  args: {
    title: removeTitle('acme'),
    text: REMOVE_TEXT,
    message: CONNECTION_IN_USE_MESSAGE,
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole('alert')).toHaveTextContent(
      CONNECTION_IN_USE_MESSAGE,
    );
    await expect(canvas.getByRole('button', { name: 'Remove' })).toBeEnabled();
  },
};

export const TrackerDatabaseDown: Story = {
  name: 'Tracker: the database does not answer',
  args: {
    title: removeTitle('acme'),
    text: REMOVE_TEXT,
    message: DATABASE_UNREACHABLE,
  },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByRole('alert')).toHaveTextContent(
      DATABASE_UNREACHABLE,
    );
  },
};

export const Webhook: Story = {
  name: 'Webhook: asks to remove it, Cancel first',
  args: { title: 'Remove Team channel?', text: REMOVE_WEBHOOK_TEXT },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const dialog = canvas.getByRole('dialog', {
      name: 'Remove Team channel?',
    });
    await expect(dialog).toHaveAccessibleDescription(REMOVE_WEBHOOK_TEXT);
    await expect(canvas.getByRole('button', { name: 'Cancel' })).toHaveFocus();
  },
};

export const WebhookFailed: Story = {
  name: 'Webhook: the failure message in the dialog',
  args: {
    title: 'Remove Team channel?',
    text: REMOVE_WEBHOOK_TEXT,
    message: SERVER_UNREACHABLE,
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole('alert')).toHaveTextContent(
      SERVER_UNREACHABLE,
    );
    await expect(canvas.getByRole('button', { name: 'Remove' })).toBeEnabled();
  },
};
