import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, waitFor, within } from 'storybook/test';
import { jobStatsLoaderOf } from './stats-job-fixtures.ts';
import { jobsRouter } from './stats-story.ts';
import { StatsJobsPage } from './StatsJobsPage.tsx';

const meta = {
  title: 'StatsPage/Jobs view layout',
  component: StatsJobsPage,
  decorators: [jobsRouter],
  args: { now: new Date('2026-03-18T12:00:00Z') },
} satisfies Meta<typeof StatsJobsPage>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Layout: Story = {
  name: 'Six tiles, failed runs count and busy time meters',
  args: { loadJobStats: jobStatsLoaderOf() },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findByRole('heading', { name: 'Runs by week' });
    await waitFor(async () => {
      await expect(
        canvasElement.querySelector('.fd-skeleton-leaving'),
      ).toBeNull();
    });
    await expect(
      canvasElement.querySelectorAll(
        '.fd-stats-jobs-figures .fd-stats-figures > div',
      ),
    ).toHaveLength(6);
    const causes = canvas
      .getByRole('heading', { name: 'Why runs fail' })
      .closest('section');
    await expect(
      within(causes ?? canvasElement).getByText('8 failed runs'),
    ).toBeVisible();
    await expect(
      within(canvas.getByRole('table', { name: 'Runners' }))
        .getAllByRole('row')
        .slice(1)
        .map(
          (row) =>
            row.querySelector<HTMLElement>('[data-meter-bar]')?.style.width,
        ),
    ).toEqual([
      '100%',
      `${String((142 / 310) * 100)}%`,
      `${String((20 / 310) * 100)}%`,
    ]);
  },
};
