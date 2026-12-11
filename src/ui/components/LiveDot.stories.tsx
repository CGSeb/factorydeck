import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect } from 'storybook/test';
import { LiveDot } from './LiveDot.tsx';
import { pillStyle } from './label-styles.ts';
import { surfaceFrame } from './story-frame.ts';

const meta = {
  title: 'Components/LiveDot',
  component: LiveDot,
  decorators: [
    surfaceFrame,
    (Story) => (
      <span data-tone="info" style={pillStyle('info')}>
        <Story />
        Building
      </span>
    ),
  ],
} satisfies Meta<typeof LiveDot>;

export default meta;

type Story = StoryObj<typeof meta>;

function dotOf(canvasElement: HTMLElement): HTMLElement | null {
  return canvasElement.querySelector<HTMLElement>('.fd-live-dot');
}

export const InARunningPill: Story = {
  play: async ({ canvasElement }) => {
    const dot = dotOf(canvasElement);
    await expect(dot).toHaveClass('fd-pulse');
    await expect(dot).toHaveAttribute('aria-hidden', 'true');
    await expect(dot?.style.background).toBe('currentcolor');
    await expect(dot).toHaveStyle({ width: '7px', height: '7px' });
  },
};

export const InDarkTheme: Story = {
  globals: { theme: 'dark' },
  play: async ({ canvasElement }) => {
    await expect(dotOf(canvasElement)).toHaveClass('fd-pulse');
  },
};
