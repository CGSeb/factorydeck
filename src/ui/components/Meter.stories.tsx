import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect } from 'storybook/test';
import { Meter } from './Meter.tsx';
import { surfaceFrame } from './story-frame.ts';

const meta = {
  title: 'Components/Meter',
  component: Meter,
  decorators: [surfaceFrame],
  args: {
    value: 30,
    max: 120,
    color: 'var(--fd-accent-ink)',
    children: '30 min',
  },
} satisfies Meta<typeof Meter>;

export default meta;

type Story = StoryObj<typeof meta>;

function barWidth(canvasElement: HTMLElement): string | null {
  return (
    canvasElement.querySelector<HTMLElement>('[data-meter-bar]')?.style.width ??
    null
  );
}

export const Partial: Story = {
  name: 'A quarter of the largest',
  play: async ({ canvasElement }) => {
    await expect(barWidth(canvasElement)).toBe('25%');
    await expect(canvasElement).toHaveTextContent('30 min');
  },
};

export const Largest: Story = {
  name: 'The largest row',
  args: { value: 120, children: '2 h' },
  play: async ({ canvasElement }) => {
    await expect(barWidth(canvasElement)).toBe('100%');
  },
};

export const Empty: Story = {
  name: 'Zero draws no bar',
  args: { value: 0, children: '0 min' },
  play: async ({ canvasElement }) => {
    await expect(barWidth(canvasElement)).toBeNull();
    await expect(canvasElement).toHaveTextContent('0 min');
  },
};
