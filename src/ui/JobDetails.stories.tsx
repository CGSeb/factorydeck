import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, within } from 'storybook/test';
import {
  JOB_NOW,
  cancelledJob,
  failedJob,
  failedRun,
  finishedJob,
  finishedRun,
  run,
  runningJob,
  waitingJobView,
} from './job-fixtures.ts';
import { JobDetails, JobResult } from './JobDetails.tsx';

const meta = {
  component: JobDetails,
  args: { job: runningJob, runs: [run(3)], now: JOB_NOW },
} satisfies Meta<typeof JobDetails>;

export default meta;

type Story = StoryObj<typeof meta>;

function text(canvasElement: HTMLElement): string {
  return canvasElement.querySelector('dl')?.textContent ?? '';
}

export const Running: Story = {
  play: async ({ canvasElement }) => {
    await expect(text(canvasElement)).toContain('Runnerbuild-box');
    await expect(text(canvasElement)).toContain('Ended—');
    await expect(text(canvasElement)).toContain('Duration29 min');
  },
};

export const Waiting: Story = {
  args: { job: waitingJobView, runs: [] },
  play: async ({ canvasElement }) => {
    await expect(
      within(canvasElement).getByText('Waiting for a runner with codex.'),
    ).toBeVisible();
  },
};

export const Failed: Story = {
  args: { job: failedJob, runs: [failedRun] },
  play: async ({ canvasElement }) => {
    await expect(text(canvasElement)).toContain('Exit code1');
    await expect(text(canvasElement)).toContain('Duration3 min');
  },
};

export const CancelledBeforeAnyRun: Story = {
  args: { job: cancelledJob, runs: [] },
  play: async ({ canvasElement }) => {
    await expect(text(canvasElement)).toContain('ReasonCancelled by Grace');
    await expect(text(canvasElement)).toContain('Runner—');
  },
};

export const WithResult: Story = {
  args: { job: finishedJob, runs: [finishedRun] },
  render: (args) => (
    <>
      <JobDetails {...args} />
      <JobResult job={args.job} />
    </>
  ),
  play: async ({ canvasElement }) => {
    await expect(
      within(canvasElement).getByRole('heading', { name: 'Result' }),
    ).toBeVisible();
  },
};
