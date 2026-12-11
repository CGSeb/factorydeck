import type { Meta, StoryObj } from '@storybook/react-vite';
import type { ReactElement } from 'react';
import { expect, fn, userEvent, waitFor, within } from 'storybook/test';
import { CliGuideFold, useCliGuide } from './CliGuideFold.tsx';
import { CONNECT_ANOTHER } from './cli-connections-view.ts';
import { heldMotionTimer } from './components/motion-timer.ts';
import {
  heldMotionFrame,
  reducedMotionQuery,
} from './components/story-motion.ts';
import { GUIDE_TITLE } from './CliInstallGuide.tsx';

const ORIGIN = 'https://deck.example.test';

function Guide({ empty }: { empty: boolean }): ReactElement {
  const guide = useCliGuide(empty);
  return (
    <CliGuideFold
      guide={guide}
      empty={empty}
      origin={ORIGIN}
      copy={fn(async () => undefined)}
    />
  );
}

const meta = {
  component: CliGuideFold,
  args: {
    guide: { open: false, phase: 'still', toggle: fn() },
    empty: false,
    origin: ORIGIN,
    copy: fn(async () => undefined),
  },
  render: () => <Guide empty={false} />,
} satisfies Meta<typeof CliGuideFold>;

export default meta;

type Story = StoryObj<typeof meta>;

function toggleOf(canvasElement: HTMLElement): HTMLElement {
  return within(canvasElement).getByRole('button', { name: CONNECT_ANOTHER });
}

function foldOf(canvasElement: HTMLElement): HTMLElement | null {
  return canvasElement.querySelector<HTMLElement>('.fd-cli-guide-fold');
}

export const Folded: Story = {
  play: async ({ canvasElement }) => {
    const toggle = toggleOf(canvasElement);
    await expect(toggle).toHaveAttribute('aria-expanded', 'false');
    await expect(
      toggle.querySelector('.fd-cli-another-chevron'),
    ).not.toBeNull();
    await expect(foldOf(canvasElement)).toBeNull();
  },
};

const unfolding = heldMotionTimer();

export const Unfolded: Story = {
  name: 'Connect another machine unfolds, then folds the guide',
  decorators: [heldMotionFrame(unfolding)],
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const toggle = toggleOf(canvasElement);
    await userEvent.click(toggle);
    await expect(toggle).toHaveAttribute('aria-expanded', 'true');
    await expect(foldOf(canvasElement)).toHaveAttribute('data-fold', 'opening');
    await expect(
      canvas.getByRole('region', { name: GUIDE_TITLE }),
    ).toBeVisible();
    unfolding.release();
    await waitFor(() =>
      expect(foldOf(canvasElement)).not.toHaveAttribute('data-fold'),
    );
    await userEvent.click(toggle);
    await expect(toggle).toHaveAttribute('aria-expanded', 'false');
    const closing = foldOf(canvasElement);
    await expect(closing).toHaveAttribute('data-fold', 'closing');
    await expect(closing).toHaveAttribute('aria-hidden', 'true');
    await expect(closing).toHaveAttribute('inert');
    await expect(toggle).toHaveFocus();
    unfolding.release();
    await waitFor(() => expect(foldOf(canvasElement)).toBeNull());
  },
};

export const ReducedMotion: Story = {
  name: 'Under reduced motion the guide opens and closes at once',
  decorators: [reducedMotionQuery],
  play: async ({ canvasElement }) => {
    const toggle = toggleOf(canvasElement);
    await userEvent.click(toggle);
    await expect(foldOf(canvasElement)).not.toHaveAttribute('data-fold');
    await userEvent.click(toggle);
    await expect(foldOf(canvasElement)).toBeNull();
  },
};

export const EmptyState: Story = {
  name: 'Empty state: the guide shows open, with no button and no fold',
  render: () => <Guide empty />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(
      canvas.queryByRole('button', { name: CONNECT_ANOTHER }),
    ).toBeNull();
    await expect(
      canvas.getByRole('region', { name: GUIDE_TITLE }),
    ).toBeVisible();
    await expect(foldOf(canvasElement)).not.toHaveAttribute('data-fold');
  },
};
