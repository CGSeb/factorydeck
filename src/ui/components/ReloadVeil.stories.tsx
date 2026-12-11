import type { Meta, StoryObj } from '@storybook/react-vite';
import { type ReactElement, useState } from 'react';
import { expect, fn, userEvent, within } from 'storybook/test';
import { ReloadVeil } from './ReloadVeil.tsx';
import { reducedMotionFrame } from './story-motion.ts';

const meta = {
  component: ReloadVeil,
  args: {
    reloading: false,
    children: (
      <>
        <p>12 issues in this period.</p>
        <button type="button" onClick={fn()}>
          Open issue #42
        </button>
      </>
    ),
  },
} satisfies Meta<typeof ReloadVeil>;

export default meta;

type Story = StoryObj<typeof meta>;

function veil(canvasElement: HTMLElement): Element | null {
  return canvasElement.querySelector('.fd-reload-veil');
}

export const Settled: Story = {
  play: async ({ canvasElement }) => {
    await expect(veil(canvasElement)).not.toHaveAttribute('aria-busy');
  },
};

export const Reloading: Story = {
  args: { reloading: true },
  play: async ({ canvasElement }) => {
    await expect(veil(canvasElement)).toHaveAttribute('aria-busy', 'true');
    const button = within(canvasElement).getByRole('button', {
      name: 'Open issue #42',
    });
    button.focus();
    await expect(button).toHaveFocus();
  },
};

function Toggle(): ReactElement {
  const [reloading, setReloading] = useState(true);
  return (
    <>
      <button
        type="button"
        onClick={() => {
          setReloading(false);
        }}
      >
        Land the data
      </button>
      <ReloadVeil reloading={reloading}>
        <p>12 issues in this period.</p>
      </ReloadVeil>
    </>
  );
}

export const Lifted: Story = {
  render: () => <Toggle />,
  play: async ({ canvasElement }) => {
    await expect(veil(canvasElement)).toHaveAttribute('aria-busy', 'true');
    await userEvent.click(
      within(canvasElement).getByRole('button', { name: 'Land the data' }),
    );
    await expect(veil(canvasElement)).not.toHaveAttribute('aria-busy');
  },
};

export const Stacked: Story = {
  args: { reloading: true, stack: true },
  play: async ({ canvasElement }) => {
    await expect(veil(canvasElement)).toHaveClass('fd-reload-stack');
  },
};

export const ReducedMotion: Story = {
  render: () => <Toggle />,
  decorators: [reducedMotionFrame],
};
