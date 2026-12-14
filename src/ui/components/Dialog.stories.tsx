import type { Meta, StoryObj } from '@storybook/react-vite';
import { useState } from 'react';
import { expect, fn, userEvent, waitFor, within } from 'storybook/test';
import { Dialog } from './Dialog.tsx';

const meta = {
  component: Dialog,
  args: {
    title: 'Delete Old App?',
    text: 'This removes its 12 sessions from FactoryDeck. The session logs on disk are not touched.',
    cancelLabel: 'Cancel',
    onCancel: fn(),
    danger: { label: 'Delete project', onClick: fn() },
  },
} satisfies Meta<typeof Dialog>;

export default meta;

type Story = StoryObj<typeof meta>;

export const WithDanger: Story = {
  args: { onCancel: fn() },
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    const dialog = canvas.getByRole('dialog', { name: 'Delete Old App?' });
    await expect(dialog).toHaveAttribute('aria-modal', 'true');
    await expect(dialog).toHaveAccessibleDescription(
      'This removes its 12 sessions from FactoryDeck. The session logs on disk are not touched.',
    );
    const cancel = canvas.getByRole('button', { name: 'Cancel' });
    const remove = canvas.getByRole('button', { name: 'Delete project' });
    await expect(cancel).toHaveFocus();
    await userEvent.tab();
    await expect(remove).toHaveFocus();
    await userEvent.tab();
    await expect(cancel).toHaveFocus();
    await userEvent.tab({ shift: true });
    await expect(remove).toHaveFocus();
    await userEvent.keyboard('{Escape}');
    await expect(args.onCancel).toHaveBeenCalledOnce();
  },
};

export const BackdropCancels: Story = {
  args: {
    onCancel: fn(),
    danger: { label: 'Delete project', onClick: fn() },
  },
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    const dialog = canvas.getByRole('dialog', { name: 'Delete Old App?' });
    const backdrop = canvasElement.querySelector('.fd-dialog-backdrop');
    if (!(backdrop instanceof HTMLElement)) throw new Error('No backdrop');
    await userEvent.click(backdrop);
    await expect(args.onCancel).toHaveBeenCalledOnce();
    await userEvent.click(dialog);
    await expect(args.onCancel).toHaveBeenCalledOnce();
    await userEvent.click(
      canvas.getByRole('button', { name: 'Delete project' }),
    );
    await expect(args.danger?.onClick).toHaveBeenCalledOnce();
  },
};

export const CancelOnly: Story = {
  args: {
    title: 'Nothing to delete',
    text: 'Old App is no longer in FactoryDeck.',
    cancelLabel: 'Close',
    danger: undefined,
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const close = canvas.getByRole('button', { name: 'Close' });
    await expect(close).toHaveFocus();
    await userEvent.tab();
    await expect(close).toHaveFocus();
  },
};

function Opener(): React.ReactElement {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" onClick={() => setOpen(true)}>
        Delete Old App
      </button>
      {open && (
        <Dialog
          title="Delete Old App?"
          text="This removes its 12 sessions from FactoryDeck."
          cancelLabel="Cancel"
          onCancel={() => setOpen(false)}
          danger={{ label: 'Delete project', onClick: fn() }}
        />
      )}
    </>
  );
}

export const ReturnsFocusToOpener: Story = {
  render: () => <Opener />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const opener = canvas.getByRole('button', { name: 'Delete Old App' });
    await userEvent.click(opener);
    await expect(canvas.getByRole('button', { name: 'Cancel' })).toHaveFocus();
    await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(canvas.queryByRole('dialog')).toBeNull());
    await expect(opener).toHaveFocus();
  },
};

export const WithLinks: Story = {
  name: 'With links',
  args: {
    title: 'Delivery figures',
    text: 'The figures of the period.',
    cancelLabel: 'Close',
    danger: undefined,
    withLinks: true,
    children: <a href="/stats">Stats</a>,
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const close = canvas.getByRole('button', { name: 'Close' });
    await expect(close).toHaveFocus();
    await userEvent.tab();
    await expect(canvas.getByRole('link', { name: 'Stats' })).toHaveFocus();
    await userEvent.tab();
    await expect(close).toHaveFocus();
  },
};

export const DangerWaiting: Story = {
  args: {
    danger: {
      label: 'Delete project',
      waitingLabel: 'Deleting the project…',
      waiting: true,
      disabled: true,
      onClick: fn(),
    },
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole('dialog')).toBeVisible();
    const waiting = canvas.getByRole('button', {
      name: 'Deleting the project…',
    });
    await expect(waiting).toBeDisabled();
    await expect(waiting).toHaveAttribute('data-danger', 'true');
    await expect(waiting.querySelector('.fd-button-label')).toHaveAttribute(
      'data-other',
      'Delete project',
    );
  },
};

export const WithDangerDark: Story = {
  globals: { theme: 'dark' },
  play: async ({ canvasElement }) => {
    const dialog = within(canvasElement).getByRole('dialog', {
      name: 'Delete Old App?',
    });
    await expect(dialog).toHaveAttribute('role', 'dialog');
    await expect(
      within(dialog).getByRole('button', { name: 'Delete project' }),
    ).toHaveAttribute('data-danger', 'true');
  },
};

function backdropOf(canvasElement: HTMLElement): HTMLElement {
  const backdrop = canvasElement.querySelector('.fd-dialog-backdrop');
  if (!(backdrop instanceof HTMLElement)) throw new Error('No backdrop');
  return backdrop;
}

export const HoldCancelWhileWaiting: Story = {
  name: 'Hold cancel: waiting disables the action and ignores cancel',
  args: {
    onCancel: fn(),
    holdCancel: true,
    danger: {
      label: 'Delete project',
      waitingLabel: 'Deleting the project…',
      waiting: true,
      onClick: fn(),
    },
  },
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    await expect(
      canvas.getByRole('button', { name: 'Deleting the project…' }),
    ).toBeDisabled();
    await userEvent.keyboard('{Escape}');
    await userEvent.click(canvas.getByRole('button', { name: 'Cancel' }));
    await userEvent.click(backdropOf(canvasElement));
    await expect(args.onCancel).not.toHaveBeenCalled();
  },
};

export const CancelWhileWaiting: Story = {
  name: 'Without hold cancel: cancel still closes while waiting',
  args: {
    onCancel: fn(),
    danger: {
      label: 'Delete project',
      waitingLabel: 'Deleting the project…',
      waiting: true,
      onClick: fn(),
    },
  },
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    await expect(
      canvas.getByRole('button', { name: 'Deleting the project…' }),
    ).toBeDisabled();
    await userEvent.click(canvas.getByRole('button', { name: 'Cancel' }));
    await expect(args.onCancel).toHaveBeenCalledOnce();
  },
};
