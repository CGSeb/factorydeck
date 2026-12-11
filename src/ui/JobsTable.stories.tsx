import type { Meta, StoryObj } from '@storybook/react-vite';
import { MemoryRouter } from 'react-router';
import { expect, within } from 'storybook/test';
import { writeGroupFolds } from './group-folds.ts';
import { JOBS_NOW, countsOf, someJobs } from './jobs-fixtures.ts';
import { groupHeaders } from './jobs-page-story.ts';
import { JOB_GROUP_FOLDS } from './jobs-view.ts';
import { JobsTable } from './JobsTable.tsx';

const meta = {
  component: JobsTable,
  args: {
    jobs: someJobs,
    counts: countsOf(someJobs).counts,
    selected: null,
    project: 'example-app',
    now: JOBS_NOW,
  },
  render: (args) => <JobsTable {...args} counts={countsOf(args.jobs).counts} />,
  decorators: [
    (Story) => {
      writeGroupFolds(JOB_GROUP_FOLDS, { ended: 'open' });
      return (
        <MemoryRouter initialEntries={['/jobs?project=example-app']}>
          <Story />
        </MemoryRouter>
      );
    },
  ],
} satisfies Meta<typeof JobsTable>;

export default meta;

type Story = StoryObj<typeof meta>;

export const EveryState: Story = {
  play: async ({ canvasElement }) => {
    const states = [
      ...canvasElement.querySelectorAll('.fd-jobs-group [data-tone]'),
    ].map((badge) => badge.textContent);
    await expect(states).toEqual([
      'Running',
      'Cancelling…',
      'Running',
      'Queued',
      'Queued',
      'Finished',
      'Cancelled',
      'Failed',
    ]);
    await expect(within(canvasElement).queryByText('Succeeded')).toBeNull();
  },
};

export const Groups: Story = {
  name: 'Cards for running jobs, a table for each other group',
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(groupHeaders(canvasElement)).toEqual([
      'Running3',
      'Queued2',
      'Ended3',
    ]);
    await expect(canvasElement.querySelectorAll('article')).toHaveLength(3);
    await expect(
      canvas
        .getAllByRole('table')
        .map((table) => table.getAttribute('aria-label')),
    ).toEqual(['Queued jobs', 'Ended jobs']);
    await expect(
      canvas.getByText('1 finished · 1 failed · 1 cancelled'),
    ).toBeVisible();
  },
};
