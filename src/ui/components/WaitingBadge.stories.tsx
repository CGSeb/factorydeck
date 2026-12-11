import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, within } from 'storybook/test';
import { surfaceFrame } from './story-frame.ts';
import { WaitingBadge } from './WaitingBadge.tsx';

const meta = {
  title: 'Components/WaitingBadge',
  component: WaitingBadge,
  decorators: [surfaceFrame],
  args: { waiting: { reference: '12', more: 0 } },
} satisfies Meta<typeof WaitingBadge>;

export default meta;

type Story = StoryObj<typeof meta>;

export const OneIssue: Story = {
  name: 'Waiting on one issue',
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText('Waiting on #12')).toHaveAttribute(
      'aria-hidden',
      'true',
    );
    await expect(canvas.getByText('Waiting on issue 12')).toHaveClass(
      'fd-visually-hidden',
    );
  },
};

export const ThreeIssues: Story = {
  name: 'Waiting on three issues',
  args: { waiting: { reference: '12', more: 2 } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText('Waiting on #12 +2')).toHaveAttribute(
      'aria-hidden',
      'true',
    );
    await expect(
      canvas.getByText('Waiting on issue 12 and 2 more'),
    ).toHaveClass('fd-visually-hidden');
  },
};

function themeStory(theme: 'light' | 'dark'): Story {
  return {
    globals: { theme },
    play: async ({ canvasElement }) => {
      const badge = within(canvasElement)
        .getByText('#12', { exact: false })
        .closest<HTMLElement>('[data-tone]');
      await expect(badge?.style.fontWeight).toBe('700');
      await expect(badge?.style.fontSize).toBe('var(--fd-text-xs)');
    },
  };
}

export const InLightTheme = themeStory('light');
export const InDarkTheme = themeStory('dark');
