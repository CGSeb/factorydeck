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
    const canvas = within(canvasElement);
    const table = canvas.getByRole('table', { name: 'Runners' });
    await expect(
      within(table)
        .getAllByRole('row')
        .map((row) => [...row.children].map((cell) => cell.textContent)),
    ).toEqual([
      ['Runner', 'Runs', 'Busy time', 'Failed', 'Peak at once'],
      ['Box-1', '17', '5 h 10 min', '24%', '2'],
      ['laptop', '9', '2 h 22 min', '44%', '1'],
      ['spare', '3', '20 min', 'Not enough data', '1'],
    ]);
    await expect(
      canvas.getByText(/Runners sharing a name count together/),
    ).toBeVisible();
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
