import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, within } from 'storybook/test';
import { BugBadge } from './BugBadge.tsx';
import { surfaceFrame } from './story-frame.ts';

const meta = {
  title: 'Components/BugBadge',
  component: BugBadge,
  decorators: [surfaceFrame],
} satisfies Meta<typeof BugBadge>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Bug: Story = {
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByText('Bug')).toHaveAttribute(
      'data-tone',
      'danger',
    );
  },
};

function themeStory(theme: 'light' | 'dark'): Story {
  return {
    globals: { theme },
    play: async ({ canvasElement }) => {
      const badge = within(canvasElement)
        .getByText('Bug')
        .closest<HTMLElement>('[data-tone]');
      await expect(badge?.style.fontWeight).toBe('700');
      await expect(badge?.style.fontSize).toBe('var(--fd-text-xs)');
    },
  };
}

export const InLightTheme = themeStory('light');
export const InDarkTheme = themeStory('dark');
