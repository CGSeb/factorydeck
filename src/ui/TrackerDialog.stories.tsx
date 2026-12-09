import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, userEvent, waitFor, within } from 'storybook/test';
import { TrackerDialog } from './TrackerDialog.tsx';
import { EMPTY_TRACKER, anyTyped, canSave } from './trackers-view.ts';

const meta = {
  component: TrackerDialog<string>,
  args: {
    title: 'A connection',
    initial: { ...EMPTY_TRACKER, name: 'acme', team: 'ENG' },
    ready: canSave,
    changed: anyTyped,
    sendingLabel: () => 'Sending…',
    send: fn(() => Promise.resolve({ status: 'done' as const, value: 'sent' })),
    onDone: fn(),
    onClose: fn(),
    onChanged: fn(),
  },
} satisfies Meta<typeof TrackerDialog<string>>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Filled: Story = {
  name: 'Filled from its initial values, reports a change',
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByLabelText('Name')).toHaveValue('acme');
    await waitFor(() => expect(args.onChanged).toHaveBeenCalledWith(true));
    await userEvent.type(canvas.getByLabelText('API key'), 'lin_api_example');
    await userEvent.click(canvas.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(args.onDone).toHaveBeenCalledWith('sent'));
    await expect(canvas.getByLabelText('API key')).toHaveValue('');
  },
};

export const KeyHintAndDisabled: Story = {
  name: 'The key field with a hint, disabled',
  args: { keyField: { hint: 'No key can be stored.', disabled: true } },
  play: async ({ canvasElement }) => {
    const key = within(canvasElement).getByLabelText('API key');
    await expect(key).toBeDisabled();
    await expect(key).toHaveAccessibleDescription('No key can be stored.');
  },
};

export const Paused: Story = {
  name: 'Paused under another dialog: Escape does not close it',
  args: { paused: true },
  play: async ({ canvasElement, args }) => {
    await userEvent.keyboard('{Escape}');
    await expect(args.onClose).not.toHaveBeenCalled();
    await expect(
      canvasElement.querySelector('.fd-dialog-backdrop'),
    ).toHaveAttribute('inert');
  },
};
