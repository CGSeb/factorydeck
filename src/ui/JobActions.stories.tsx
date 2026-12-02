import type { Meta, StoryObj } from '@storybook/react-vite';
import { MemoryRouter } from 'react-router';
import { expect, fn, within } from 'storybook/test';
import { finishedJob, runningJob } from './job-fixtures.ts';
import { CancelJobDialog, JobActions } from './JobActions.tsx';

const meta = {
  component: JobActions,
  args: {
    job: runningJob,
    busy: undefined,
    message: undefined,
    onAsk: fn(),
    onRerun: fn(),
  },
  decorators: [
    (Story) => (
      <MemoryRouter>
        <Story />
      </MemoryRouter>
    ),
  ],
} satisfies Meta<typeof JobActions>;

export default meta;

type Story = StoryObj<typeof meta>;

export const CanCancel: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole('button', { name: 'Cancel' })).toBeEnabled();
    await expect(
      canvas.queryByRole('button', { name: 'Run again' }),
    ).toBeNull();
  },
};

export const Queuing: Story = {
  args: { job: finishedJob, busy: 'rerun' },
  play: async ({ canvasElement }) => {
    await expect(
      within(canvasElement).getByRole('button', { name: 'Queuing…' }),
    ).toBeDisabled();
  },
};

export const Refused: Story = {
  args: {
    job: finishedJob,
    message: { text: 'Issue #46 already has a job', jobId: 9 },
  },
  play: async ({ canvasElement }) => {
    await expect(
      within(canvasElement).getByRole('link', { name: 'Open its job' }),
    ).toHaveAttribute('href', '/jobs/9');
  },
};

export const Unreachable: Story = {
  args: {
    job: finishedJob,
    message: { text: 'Could not reach the server' },
  },
};

export const DialogBusy: Story = {
  render: () => (
    <CancelJobDialog
      busy
      onKeep={() => undefined}
      onConfirm={() => undefined}
    />
  ),
  play: async ({ canvasElement }) => {
    await expect(
      within(canvasElement).getByRole('button', { name: 'Cancelling…' }),
    ).toBeDisabled();
  },
};
