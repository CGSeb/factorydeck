import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, within } from 'storybook/test';
import { jobStatsOf, smallSampleJobStats } from './stats-job-fixtures.ts';
import { RunnersTable } from './StatsJobsTables.tsx';

const meta = {
  title: 'StatsPage/Runners table',
  component: RunnersTable,
} satisfies Meta<typeof RunnersTable>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Runners: Story = {
  args: { jobs: jobStatsOf() },
  play: async ({ canvasElement }) => {
    const table = within(canvasElement).getByRole('table', { name: 'Runners' });
    await expect(within(table).getAllByRole('row')).toHaveLength(4);
    await expect(within(table).getByText('Box-1')).toBeVisible();
    await expect(within(table).getByText('24%')).toBeVisible();
  },
};

export const FewRuns: Story = {
  name: 'A runner with fewer than 5 runs',
  args: { jobs: smallSampleJobStats },
  play: async ({ canvasElement }) => {
    await expect(
      within(canvasElement).getByText('Not enough data'),
    ).toBeVisible();
    await expect(within(canvasElement).getByText('26 min')).toBeVisible();
  },
};
