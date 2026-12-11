import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, within } from 'storybook/test';
import {
  JOB_NOW,
  failedJob,
  failedRun,
  run,
  runningJob,
  waitingJobView,
} from './job-fixtures.ts';
import { JobDetails, RunNote } from './JobDetails.tsx';

const meta = {
  component: JobDetails,
  args: { job: runningJob, runs: [run(3)], run: run(3), now: JOB_NOW },
} satisfies Meta<typeof JobDetails>;

export default meta;

type Story = StoryObj<typeof meta>;

function lifeSteps(canvasElement: HTMLElement): string[] {
  const life = within(canvasElement).getByRole('list', {
    name: 'Life of the job',
  });
  return [...life.querySelectorAll('li')].map((step) => step.textContent);
}

const TIME = String.raw`\d{1,2} Mar, \d\d:\d\d`;

export const EveryLifeStep: Story = {
  name: 'Life of the job, every step',
  args: {
    job: failedJob,
    runs: [{ ...failedRun, waitedMs: 95_000 }],
    run: { ...failedRun, waitedMs: 95_000 },
  },
  play: async ({ canvasElement }) => {
    const [queued, running, ended] = lifeSteps(canvasElement);
    await expect(queued).toMatch(new RegExp(`^Queued${TIME} · waited 1 min$`));
    await expect(running).toMatch(
      new RegExp(`^Runningrun 1 · since ${TIME} · \\d+ min$`),
    );
    await expect(ended).toMatch(new RegExp(`^Ended${TIME}$`));
    await expect(
      canvasElement.querySelector('[aria-current="step"]'),
    ).toHaveAttribute('data-step', 'ended');
    await expect(
      [...canvasElement.querySelectorAll('.fd-job-life-step')].map((step) =>
        step.getAttribute('data-tone'),
      ),
    ).toEqual(['queued', 'running', 'failed']);
  },
};

export const LifeHere: Story = {
  name: 'Life of the job, running here',
  play: async ({ canvasElement }) => {
    const [, running, ended] = lifeSteps(canvasElement);
    await expect(running).toMatch(
      new RegExp(`^Running · hererun 3 · since ${TIME} · 29 min$`),
    );
    await expect(ended).toBe('Endednot yet');
    await expect(
      canvasElement.querySelector('[aria-current="step"]'),
    ).toHaveAttribute('data-step', 'running');
  },
};

export const LifeAfterAFailedRun: Story = {
  name: 'Life of the job, after a failed run',
  args: {
    job: runningJob,
    runs: [
      run(21, { attempt: 1, endedAt: '2026-03-12T09:20:00Z', exitCode: 1 }),
      run(22, { attempt: 2 }),
    ],
    run: run(22, { attempt: 2 }),
  },
  play: async ({ canvasElement }) => {
    const [, , ended] = lifeSteps(canvasElement);
    await expect(ended).toMatch(
      new RegExp(`^Endednot yet · run 1 failed at ${TIME}$`),
    );
  },
};

export const LifeCancelling: Story = {
  name: 'Life of the job, cancelling',
  args: { job: { ...runningJob, cancelRequested: true } },
  play: async ({ canvasElement }) => {
    const [, running, ended] = lifeSteps(canvasElement);
    await expect(running).toBe(
      'Cancelling… · herewaiting for build-box to stop the agent',
    );
    await expect(ended).toBe('Endedonce the runner stops');
    await expect(
      canvasElement.querySelector('[data-step="running"]'),
    ).toHaveAttribute('data-tone', 'cancelling');
  },
};

export const LifeStepsNotYet: Story = {
  name: 'Life of the job, steps not reached',
  args: { job: waitingJobView, runs: [], run: undefined },
  play: async ({ canvasElement }) => {
    const [queued, running, ended] = lifeSteps(canvasElement);
    await expect(queued).toMatch(new RegExp(`^Queued${TIME}$`));
    await expect(running).toBe('Runningnot yet');
    await expect(ended).toBe('Endednot yet');
  },
};

export const LiveNote: Story = {
  render: () => <RunNote job={runningJob} run={run(5)} />,
  play: async ({ canvasElement }) => {
    await expect(canvasElement).toHaveTextContent('Live · new lines every 2 s');
  },
};

export const LiveNoteWithAnotherInterval: Story = {
  render: () => <RunNote job={runningJob} run={run(5)} pollMs={500} />,
  play: async ({ canvasElement }) => {
    await expect(canvasElement).toHaveTextContent(
      'Live · new lines every 0.5 s',
    );
  },
};

export const EndedRunNote: Story = {
  render: () => (
    <RunNote
      job={failedJob}
      run={run(5, {
        endedAt: '2026-03-12T09:50:00Z',
        exitCode: 1,
        waitedMs: 125_000,
        tokens: 1_200_000,
        sessionId: 'x1',
      })}
    />
  ),
  play: async ({ canvasElement }) => {
    await expect(canvasElement).toHaveTextContent(
      'Waited 2 min · Tokens 1.2M · exit code 1',
    );
    await expect(
      within(canvasElement).getByRole('link', { name: '1.2M' }),
    ).toHaveAttribute('href', '/sessions/x1');
  },
};

export const EndedRunNoteWithoutData: Story = {
  render: () => (
    <RunNote
      job={failedJob}
      run={run(6, { endedAt: '2026-03-12T09:50:00Z' })}
    />
  ),
  play: async ({ canvasElement }) => {
    await expect(canvasElement).toHaveTextContent('Waited — · Tokens —');
    await expect(within(canvasElement).queryByRole('link')).toBeNull();
  },
};
