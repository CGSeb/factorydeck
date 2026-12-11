import type { Meta, StoryObj } from '@storybook/react-vite';
import { type ReactElement, useId, useRef, useState } from 'react';
import { expect, fn, userEvent, waitFor, within } from 'storybook/test';
import { storyGate } from '../story-gate.ts';
import { ButtonLabel } from './ButtonLabel.tsx';
import { DialogShell } from './DialogShell.tsx';
import { useDialogFocus } from './dialog-focus.ts';
import { reducedMotionFrame } from './story-motion.ts';

const sent = storyGate();

function SendDialog({
  onClose,
  send,
}: {
  onClose: () => void;
  send: () => Promise<void>;
}): ReactElement {
  const title = useId();
  const text = useId();
  const panel = useRef<HTMLDivElement>(null);
  const [sending, setSending] = useState(false);
  const cancel = useDialogFocus(onClose, panel);
  return (
    <DialogShell
      panel={panel}
      labelledBy={title}
      describedBy={text}
      onBackdrop={onClose}
    >
      <h2 id={title} className="fd-dialog-title">
        Send the answer?
      </h2>
      <p id={text} className="fd-dialog-text">
        The answer goes to the issue as a comment.
      </p>
      <div className="fd-dialog-actions">
        <button
          type="button"
          ref={cancel}
          className="fd-control fd-dialog-button"
          onClick={onClose}
        >
          Cancel
        </button>
        <button
          type="button"
          className="fd-control fd-dialog-button"
          data-primary="true"
          disabled={sending}
          onClick={() => {
            setSending(true);
            void send().then(onClose);
          }}
        >
          <ButtonLabel label="Send" waitingLabel="Sending…" waiting={sending} />
        </button>
      </div>
    </DialogShell>
  );
}

function Opener({ send }: { send: () => Promise<void> }): ReactElement {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        className="fd-control fd-dialog-button"
        onClick={() => {
          setOpen(true);
        }}
      >
        Answer
      </button>
      {open && (
        <SendDialog
          send={send}
          onClose={() => {
            setOpen(false);
          }}
        />
      )}
    </>
  );
}

const meta = {
  title: 'Components/DialogShell',
  component: Opener,
  args: { send: fn(async () => sent.passed()) },
  beforeEach: () => {
    sent.close();
  },
} satisfies Meta<typeof Opener>;

export default meta;

type Story = StoryObj<typeof meta>;

function liveBackdrops(canvasElement: HTMLElement): Element[] {
  return [
    ...canvasElement.querySelectorAll(
      '.fd-dialog-backdrop:not([data-leaving])',
    ),
  ];
}

async function openDialog(canvasElement: HTMLElement): Promise<HTMLElement> {
  const canvas = within(canvasElement);
  const opener = canvas.getByRole('button', { name: 'Answer' });
  await userEvent.click(opener);
  const dialog = canvas.getByRole('dialog', { name: 'Send the answer?' });
  await expect(dialog).toHaveAttribute('aria-modal', 'true');
  await expect(canvas.getByRole('button', { name: 'Cancel' })).toHaveFocus();
  return opener;
}

export const OpensAndClosesAfterTheAction: Story = {
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    const opener = await openDialog(canvasElement);
    await userEvent.click(canvas.getByRole('button', { name: 'Send' }));
    await expect(args.send).toHaveBeenCalledOnce();
    const waiting = canvas.getByRole('button', { name: 'Sending…' });
    await expect(waiting).toBeDisabled();
    await expect(waiting.querySelector('.fd-button-label')).toHaveAttribute(
      'data-other',
      'Send',
    );
    sent.open();
    await waitFor(() => expect(canvas.queryByRole('dialog')).toBeNull());
    await expect(opener).toHaveFocus();
    await waitFor(() => expect(liveBackdrops(canvasElement)).toHaveLength(0));
  },
};

export const ClosesWithEscape: Story = {
  play: async ({ canvasElement }) => {
    const opener = await openDialog(canvasElement);
    await userEvent.keyboard('{Escape}');
    await expect(within(canvasElement).queryByRole('dialog')).toBeNull();
    await expect(opener).toHaveFocus();
  },
};

export const ClosesWithTheBackdrop: Story = {
  play: async ({ canvasElement }) => {
    const opener = await openDialog(canvasElement);
    const [backdrop] = liveBackdrops(canvasElement);
    if (!(backdrop instanceof HTMLElement)) throw new Error('No backdrop');
    await userEvent.click(backdrop);
    await expect(within(canvasElement).queryByRole('dialog')).toBeNull();
    await expect(opener).toHaveFocus();
  },
};

export const Dark: Story = {
  globals: { theme: 'dark' },
  play: async ({ canvasElement }) => {
    await openDialog(canvasElement);
  },
};

export const Light: Story = {
  globals: { theme: 'light' },
  play: async ({ canvasElement }) => {
    await openDialog(canvasElement);
  },
};

export const ReducedMotion: Story = {
  decorators: [reducedMotionFrame],
  play: async ({ canvasElement }) => {
    const opener = await openDialog(canvasElement);
    await userEvent.click(
      within(canvasElement).getByRole('button', { name: 'Cancel' }),
    );
    await expect(within(canvasElement).queryByRole('dialog')).toBeNull();
    await expect(opener).toHaveFocus();
    await waitFor(() =>
      expect(
        canvasElement.querySelectorAll('.fd-dialog-backdrop'),
      ).toHaveLength(0),
    );
  },
};
