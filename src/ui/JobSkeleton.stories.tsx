import type { Meta, StoryObj } from '@storybook/react-vite';
import { MemoryRouter } from 'react-router';
import { expect, within } from 'storybook/test';
import { JobSkeleton } from './JobSkeleton.tsx';

const meta = {
  component: JobSkeleton,
  args: { project: 'demo' },
  decorators: [
    (Story) => (
      <MemoryRouter>
        <Story />
      </MemoryRouter>
    ),
  ],
} satisfies Meta<typeof JobSkeleton>;

export default meta;

type Story = StoryObj<typeof meta>;

export const FirstLoad: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole('link', { name: '← Jobs' })).toHaveAttribute(
      'href',
      '/jobs?project=demo',
    );
    await expect(
      canvas.getByRole('heading', { level: 1, name: 'Job' }),
    ).toBeInTheDocument();
    await expect(
      canvasElement.querySelectorAll('.fd-job-life .fd-skeleton-card'),
    ).toHaveLength(3);
    await expect(
      canvasElement.querySelectorAll('.fd-job-facts .fd-skeleton-card'),
    ).toHaveLength(6);
  },
};
