import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, within } from 'storybook/test';
import { FailedJobsBadge } from './FailedJobsBadge.tsx';
import { surfaceFrame } from './story-frame.ts';

const meta = {
  title: 'Components/FailedJobsBadge',
  component: FailedJobsBadge,
  decorators: [surfaceFrame],
  args: { count: 1, project: 'example-app', reference: '12' },
} satisfies Meta<typeof FailedJobsBadge>;

export default meta;

type Story = StoryObj<typeof meta>;

export const OneJob: Story = {
  name: 'One failed job',
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const link = canvas.getByRole('link', {
      name: 'Failed jobs, 1 failed job of issue #12',
    });
    await expect(link).toHaveAttribute(
      'href',
      '/jobs?project=example-app&state=ended',
    );
    await expect(canvas.getByText('Failed job 1')).toHaveAttribute(
      'aria-hidden',
      'true',
    );
    await expect(
      canvasElement.querySelector('.fd-failed-jobs-badge'),
    ).toHaveAttribute('data-tone', 'danger');
  },
};

export const SeveralJobs: Story = {
  name: 'Several failed jobs',
  args: { count: 3 },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(
      canvas.getByRole('link', {
        name: 'Failed jobs, 3 failed jobs of issue #12',
      }),
    ).toBeInTheDocument();
    await expect(canvas.getByText('Failed jobs 3')).toBeInTheDocument();
  },
};

export const AboveNinetyNine: Story = {
  name: 'More than 99 failed jobs',
  args: { count: 120 },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText('Failed jobs 99+')).toBeInTheDocument();
    await expect(
      canvas.getByRole('link', {
        name: 'Failed jobs, 120 failed jobs of issue #12',
      }),
    ).toBeInTheDocument();
  },
};

function themeStory(theme: 'light' | 'dark'): Story {
  return {
    globals: { theme },
    play: async ({ canvasElement }) => {
      const badge = within(canvasElement)
        .getByRole('link')
        .closest<HTMLElement>('[data-tone]');
      await expect(badge?.style.fontWeight).toBe('700');
      await expect(badge?.style.fontSize).toBe('var(--fd-text-xs)');
    },
  };
}

export const InLightTheme = themeStory('light');
export const InDarkTheme = themeStory('dark');
