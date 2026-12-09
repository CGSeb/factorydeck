import type { Meta, StoryObj } from '@storybook/react-vite';
import { MemoryRouter } from 'react-router';
import { expect, within } from 'storybook/test';
import {
  JOBS_NOW,
  cancelledJob,
  countsOf,
  cancellingJob,
  failedJob,
  finishedJob,
  heldJob,
  heldWithoutRunnerJob,
  job,
  kindJobs,
  longActionJob,
  queuedJob,
  runningJob,
  someJobs,
  untitledKindJobs,
  waitingForJiraJob,
  waitingForLabelsJob,
  waitingForProjectJob,
  waitingForTrackerJob,
  waitingJob,
} from './jobs-fixtures.ts';
import { writeGroupFolds } from './group-folds.ts';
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

const JOB_ROWS = 'tbody tr:not(.fd-table-group)';

function cells(canvasElement: HTMLElement): string[] {
  const row = canvasElement.querySelectorAll(JOB_ROWS)[0];
  return [...(row?.children ?? [])].map((cell) => cell.textContent);
}

function when(canvasElement: HTMLElement): HTMLElement | null {
  return canvasElement.querySelector('tbody time');
}

export const EveryState: Story = {
  play: async ({ canvasElement }) => {
    const states = [...canvasElement.querySelectorAll(JOB_ROWS)].map(
      (row) => row.querySelector('[data-tone]')?.textContent,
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

export const Queued: Story = {
  args: { jobs: [queuedJob] },
  play: async ({ canvasElement }) => {
    await expect(cells(canvasElement)).toEqual([
      'Build Export the board as CSV (#41)',
      'Queued',
      'Claude Code',
      '—',
      'Ada',
      'queued 12 min ago',
    ]);
    await expect(when(canvasElement)?.getAttribute('title')).toMatch(
      /^Queued 12 Mar, \d\d:\d\d$/,
    );
  },
};

export const WaitingForAnAgent: Story = {
  name: 'Queued, waiting for a runner with its agent',
  args: { jobs: [waitingJob] },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(
      canvas.getByText('Waiting for a runner with codex'),
    ).toBeVisible();
    await expect(cells(canvasElement)[3]).toBe('—');
  },
};

export const WaitingForProject: Story = {
  name: 'Queued, waiting for a runner that takes its project',
  args: { jobs: [waitingForProjectJob] },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(
      canvas.getByText('Waiting for a runner that takes Example App'),
    ).toBeVisible();
  },
};

export const WaitingForTracker: Story = {
  name: 'Queued, waiting for a runner with a Linear API key',
  args: { jobs: [waitingForTrackerJob] },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(
      canvas.getByText('Waiting for a runner with a Linear API key'),
    ).toBeVisible();
    await expect(canvas.queryByText(/with the labels/)).toBeNull();
  },
};

export const WaitingForJira: Story = {
  name: 'Queued, waiting for a runner with a Jira API token',
  args: { jobs: [waitingForJiraJob] },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(
      canvas.getByText('Waiting for a runner with a Jira API token'),
    ).toBeVisible();
    await expect(canvas.queryByText(/with the labels/)).toBeNull();
  },
};

export const WaitingForLabels: Story = {
  name: 'Queued, waiting for a runner with its labels',
  args: { jobs: [waitingForLabelsJob] },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(
      canvas.getByText('Waiting for a runner with the labels gpu, linux'),
    ).toBeVisible();
    await expect(cells(canvasElement)[3]).toBe('—');
  },
};

export const Running: Story = {
  args: { jobs: [runningJob] },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(
      canvas.getByText('pnpm vitest run src/ui/sessions-api.test.ts'),
    ).toHaveAttribute('title', 'pnpm vitest run src/ui/sessions-api.test.ts');
    await expect(cells(canvasElement)[1]).toBe('Running');
    await expect(cells(canvasElement)[3]).toBe('build-box');
    await expect(cells(canvasElement)[5]).toBe('running for 29 min');
    await expect(when(canvasElement)?.getAttribute('title')).toMatch(
      /^Queued 12 Mar, \d\d:\d\d\nStarted 12 Mar, \d\d:\d\d$/,
    );
  },
};

export const RunningWithALongLastAction: Story = {
  args: { jobs: [longActionJob] },
  play: async ({ canvasElement }) => {
    const note = canvasElement.querySelector('.fd-job-note');
    await expect(note).toHaveAttribute('title', longActionJob.lastAction);
    await expect(note).toHaveTextContent(longActionJob.lastAction ?? '');
    await expect(cells(canvasElement)[5]).toBe('running for 1 h 20 min');
  },
};

export const Cancelling: Story = {
  args: { jobs: [cancellingJob] },
  play: async ({ canvasElement }) => {
    const badge = canvasElement.querySelector('tbody [data-tone]');
    await expect(badge).toHaveTextContent('Cancelling…');
    await expect(badge).toHaveAttribute('data-tone', 'danger');
  },
};

export const Finished: Story = {
  args: { jobs: [finishedJob] },
  play: async ({ canvasElement }) => {
    await expect(cells(canvasElement)).toEqual([
      'Build Show the runner version (#46)',
      'Finished',
      'Claude Code',
      'build-box',
      'Ada',
      '1 h ago · 1 h 20 min',
    ]);
    await expect(canvasElement.querySelector('.fd-job-note')).toBeNull();
    await expect(when(canvasElement)?.getAttribute('title')).toMatch(
      /^Queued 12 Mar, \d\d:\d\d\nStarted 12 Mar, \d\d:\d\d\nEnded 12 Mar, \d\d:\d\d$/,
    );
  },
};

export const Failed: Story = {
  args: { jobs: [failedJob] },
  play: async ({ canvasElement }) => {
    const note = canvasElement.querySelector('.fd-job-note');
    await expect(note).toHaveAttribute('title', failedJob.failure);
    const [issue = '', state, , , , time] = cells(canvasElement);
    await expect(issue.startsWith('Build #47The agent exited')).toBe(true);
    await expect(state).toBe('Failed');
    await expect(time).toBe('1 d ago · 3 min');
    await expect(
      canvasElement.querySelector('tbody [data-tone]'),
    ).toHaveAttribute('data-tone', 'danger');
  },
};

export const CancelledWhileQueued: Story = {
  args: { jobs: [cancelledJob] },
  play: async ({ canvasElement }) => {
    const [issue, state, , runner, by, time] = cells(canvasElement);
    await expect(issue).toBe(
      'Build Sort the team by name (#48)Cancelled by Grace',
    );
    await expect(state).toBe('Cancelled');
    await expect(runner).toBe('—');
    await expect(by).toBe('—');
    await expect(time).toBe('3 h ago');
  },
};

function issueCells(canvasElement: HTMLElement): (string | null)[] {
  return [...canvasElement.querySelectorAll('tbody th a')].map(
    (link) => link.textContent,
  );
}

export const EveryKind: Story = {
  name: 'Each kind of job',
  args: { jobs: kindJobs },
  play: async ({ canvasElement }) => {
    await expect(issueCells(canvasElement)).toEqual([
      'Build Lost filter (#50)',
      'Fix Lost filter (#50)',
      'Answer and fix Lost filter (#50)',
      'Answer and build Lost filter (#50)',
      'Changes on #7 for Lost filter (#50)',
    ]);
    await expect(
      within(canvasElement).getByRole('link', {
        name: 'Changes on #7 for Lost filter (#50)',
      }),
    ).toHaveAttribute('href', '/jobs/15?project=example-app');
  },
};

export const EveryKindWithoutTitle: Story = {
  name: 'Each kind of job without a collected title',
  args: { jobs: untitledKindJobs },
  play: async ({ canvasElement }) => {
    await expect(issueCells(canvasElement)).toEqual([
      'Build #50',
      'Fix #50',
      'Answer and fix #50',
      'Answer and build #50',
      'Changes on #7 for #50',
    ]);
  },
};

export const HeldQueued: Story = {
  name: 'Queued, waiting on issues',
  args: { jobs: [heldJob, heldWithoutRunnerJob] },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const rows = [...canvasElement.querySelectorAll(JOB_ROWS)];
    const lines = rows.map(
      (row) =>
        row.querySelector('.fd-job-waiting [aria-hidden="true"]')?.textContent,
    );
    await expect(lines).toEqual(['Waiting on #12 +1', 'Waiting on #12']);
    await expect(
      canvas.getByText('Waiting on issue 12 and 1 more'),
    ).toHaveClass('fd-visually-hidden');
    await expect(canvas.queryByText(/Waiting for a runner/)).toBeNull();
    await expect(canvasElement.querySelector('.fd-job-waiting a')).toBeNull();
  },
};

export const KeyReference: Story = {
  name: 'Key reference',
  args: {
    jobs: [
      job(18, {
        issue: { number: null, reference: 'ENG-123', title: null },
        waitingOn: [],
        waitingOnReferences: ['ENG-124'],
      }),
    ],
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(cells(canvasElement)[0]).toMatch(/^Build ENG-123/);
    await expect(canvas.getByText('Waiting on ENG-124')).toBeVisible();
    await expect(canvas.getByText('Waiting on issue ENG-124')).toHaveClass(
      'fd-visually-hidden',
    );
  },
};
