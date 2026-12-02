import type { Meta, StoryObj } from '@storybook/react-vite';
import { MemoryRouter } from 'react-router';
import { expect, within } from 'storybook/test';
import {
  JOBS_NOW,
  cancelledJob,
  cancellingJob,
  failedJob,
  finishedJob,
  longActionJob,
  queuedJob,
  runningJob,
  someJobs,
  waitingForLabelsJob,
  waitingJob,
} from './jobs-fixtures.ts';
import { JobsTable } from './JobsTable.tsx';

const meta = {
  component: JobsTable,
  args: { jobs: someJobs, project: 'example-app', now: JOBS_NOW },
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

function cells(canvasElement: HTMLElement): string[] {
  const row = canvasElement.querySelectorAll('tbody tr')[0];
  return [...(row?.children ?? [])].map((cell) => cell.textContent);
}

function when(canvasElement: HTMLElement): HTMLElement | null {
  return canvasElement.querySelector('tbody time');
}

export const EveryState: Story = {
  play: async ({ canvasElement }) => {
    const states = [...canvasElement.querySelectorAll('tbody tr')].map(
      (row) => row.querySelector('[data-tone]')?.textContent,
    );
    await expect(states).toEqual([
      'Queued',
      'Queued',
      'Running',
      'Cancelling…',
      'Running',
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
      'Export the board as CSV (#41)',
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
    await expect(badge).toHaveAttribute('data-tone', 'warning');
  },
};

export const Finished: Story = {
  args: { jobs: [finishedJob] },
  play: async ({ canvasElement }) => {
    await expect(cells(canvasElement)).toEqual([
      'Show the runner version (#46)',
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
    await expect(issue.startsWith('#47The agent exited')).toBe(true);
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
    await expect(issue).toBe('Sort the team by name (#48)Cancelled by Grace');
    await expect(state).toBe('Cancelled');
    await expect(runner).toBe('—');
    await expect(by).toBe('—');
    await expect(time).toBe('3 h ago');
  },
};
