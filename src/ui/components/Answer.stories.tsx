import type { Meta, StoryObj } from '@storybook/react-vite';
import { type ReactElement, useState } from 'react';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import { storyGate } from '../story-gate.ts';
import { Answer } from './Answer.tsx';
import { ButtonLabel } from './ButtonLabel.tsx';
import { surfaceFrame } from './story-frame.ts';

const REFUSED = 'The runner did not answer. Try again.';
const answered = storyGate();

function SaveForm({ outcome }: { outcome: 'refused' | 'saved' }): ReactElement {
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string>();
  const [saved, setSaved] = useState('');
  return (
    <div className="fd-project-settings-actions">
      <button
        type="button"
        className="fd-control fd-dialog-button"
        data-primary="true"
        disabled={sending}
        onClick={() => {
          setSending(true);
          setError(undefined);
          setSaved('');
          void answered.passed().then(() => {
            setSending(false);
            if (outcome === 'refused') setError(REFUSED);
            else setSaved('Saved');
          });
        }}
      >
        <ButtonLabel label="Save" waitingLabel="Saving…" waiting={sending} />
      </button>
      <Answer
        as="span"
        className="fd-project-settings-saved"
        role="status"
        text={saved}
      />
      <Answer className="fd-dialog-message" text={error} />
    </div>
  );
}

const meta = {
  title: 'Components/Answer',
  component: SaveForm,
  decorators: [surfaceFrame],
  args: { outcome: 'refused' },
  beforeEach: () => {
    answered.close();
  },
} satisfies Meta<typeof SaveForm>;

export default meta;

type Story = StoryObj<typeof meta>;

export const RefusedTwice: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole('button', { name: 'Save' }));
    await expect(
      canvas.getByRole('button', { name: 'Saving…' }),
    ).toBeDisabled();
    answered.open();
    await waitFor(() =>
      expect(canvas.getByRole('alert')).toHaveTextContent(REFUSED),
    );
    const region = canvas.getByRole('alert');
    const first = region.querySelector('.fd-answer');
    await expect(first).toHaveTextContent(REFUSED);
    await userEvent.click(canvas.getByRole('button', { name: 'Save' }));
    await waitFor(() =>
      expect(canvas.getByRole('alert')).toHaveTextContent(REFUSED),
    );
    await expect(canvas.getByRole('alert')).toBe(region);
    await expect(region.querySelector('.fd-answer')).not.toBe(first);
  },
};

export const Saved: Story = {
  args: { outcome: 'saved' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const region = canvas.getByRole('status');
    await expect(region).toBeEmptyDOMElement();
    answered.open();
    await userEvent.click(canvas.getByRole('button', { name: 'Save' }));
    await waitFor(() =>
      expect(canvas.getByRole('status')).toHaveTextContent('Saved'),
    );
    await expect(canvas.getByRole('status')).toBe(region);
    await expect(region.querySelector('.fd-answer')).toHaveTextContent('Saved');
  },
};
