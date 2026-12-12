import type { Meta, StoryObj } from '@storybook/react-vite';
import { MemoryRouter } from 'react-router';
import { expect, within } from 'storybook/test';
import { GroupedCard } from './components/GroupedTables.tsx';
import {
  groupTableHeadings,
  groupTableNames,
} from './components/grouped-story.ts';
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
          <GroupedCard label="Jobs" look="plain">
            <Story />
          </GroupedCard>
        </MemoryRouter>
      );
    },
  ],
} satisfies Meta<typeof JobsTable>;

export default meta;

type Story = StoryObj<typeof meta>;

export const EveryState: Story = {
  play: async ({ canvasElement }) => {
    const states = [...canvasElement.querySelectorAll('[data-tone]')].map(
      (badge) => badge.textContent,
    );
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
    await expect(groupTableNames(canvasElement)).toEqual(['Queued', 'Ended']);
    for (const name of ['Queued', 'Ended']) {
      await expect(
        groupTableHeadings(canvas.getByRole('table', { name })),
      ).toEqual(['Issue', 'State', 'Agent', 'Runner', 'Started by', 'When']);
    }
    const running = canvas.getByRole('heading', { level: 2, name: /^Running/ });
    await expect(running.closest('.fd-table-scroll')).toBeNull();
    await expect(
      canvas.getByText('1 finished · 1 failed · 1 cancelled'),
    ).toBeVisible();
  },
};
