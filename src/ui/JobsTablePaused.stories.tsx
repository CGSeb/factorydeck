import type { Meta, StoryObj } from '@storybook/react-vite';
import { MemoryRouter } from 'react-router';
import { expect, within } from 'storybook/test';
import {
  JOBS_NOW,
  countsOf,
  pausedCancellingJob,
  pausedJob,
  runningJob,
} from './jobs-fixtures.ts';
import { JobsTable } from './JobsTable.tsx';

const meta = {
  component: JobsTable,
  args: {
    jobs: [runningJob, pausedJob],
    counts: countsOf([runningJob, pausedJob]).counts,
    selected: null,
    project: 'example-app',
    now: JOBS_NOW,
  },
  render: (args) => <JobsTable {...args} counts={countsOf(args.jobs).counts} />,
  decorators: [
    (Story) => (
      <MemoryRouter initialEntries={['/jobs?project=example-app']}>
        <Story />
      </MemoryRouter>
    ),
  ],
} satisfies Meta<typeof JobsTable>;

export default meta;

type Story = StoryObj<typeof meta>;

const JOB_ROWS = 'tbody tr:not(.fd-table-group)';

export const Paused: Story = {
  name: 'Paused on a usage limit',
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const rows = [...canvasElement.querySelectorAll(JOB_ROWS)];
    await expect(
      rows.map((row) => row.querySelector('[data-tone]')?.textContent),
    ).toEqual(['Running', 'Paused']);
    const badge = rows[1]?.querySelector('[data-tone]');
    await expect(badge).toHaveAttribute('data-tone', 'warning');
    const resume = rows[1]?.querySelector('.fd-job-waiting');
    await expect(resume?.textContent).toMatch(/^Resumes 12 Mar, \d\d:\d\d$/);
    await expect(canvas.getByText('pnpm check')).toHaveClass('fd-job-note');
    const groups = [...canvasElement.querySelectorAll('.fd-table-group')];
    await expect(groups.map((group) => group.textContent)).toEqual([
      expect.stringMatching(/^Running.*2$/),
    ]);
  },
};

export const PausedCancelling: Story = {
  name: 'Paused, being cancelled',
  args: { jobs: [pausedCancellingJob] },
  play: async ({ canvasElement }) => {
    const badge = canvasElement.querySelector(`${JOB_ROWS} [data-tone]`);
    await expect(badge).toHaveTextContent('Cancelling…');
    await expect(badge).toHaveAttribute('data-tone', 'danger');
    await expect(within(canvasElement).queryByText(/Resumes/)).toBeNull();
  },
};
