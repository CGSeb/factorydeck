import type { Meta, StoryObj } from '@storybook/react-vite';
import { MemoryRouter } from 'react-router';
import { expect, within } from 'storybook/test';
import { JobCard } from './JobCard.tsx';
import {
  JOBS_NOW,
  cancellingJob,
  job,
  longActionJob,
  otherProjectJob,
  pausedCancellingJob,
  pausedJob,
  runningJob,
} from './jobs-fixtures.ts';
import { WASH_CLASS } from './components/DataTable.tsx';

const meta = {
  component: JobCard,
  args: {
    job: runningJob,
    project: 'example-app',
    showProject: false,
    now: JOBS_NOW,
    washed: false,
  },
  decorators: [
    (Story) => (
      <MemoryRouter initialEntries={['/jobs?project=example-app']}>
        <Story />
      </MemoryRouter>
    ),
  ],
} satisfies Meta<typeof JobCard>;

export default meta;

type Story = StoryObj<typeof meta>;

function dot(canvasElement: HTMLElement): Element | null {
  return canvasElement.querySelector('.fd-job-card-dot');
}

export const Running: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(
      canvas.getByRole('link', { name: 'Build Group sessions by day (#43)' }),
    ).toHaveAttribute('href', '/jobs/3?project=example-app');
    await expect(canvas.getByText('Running')).toHaveAttribute(
      'data-tone',
      'info',
    );
    await expect(canvas.getByText('Last action')).toBeVisible();
    await expect(
      canvas.getByText('pnpm vitest run src/ui/sessions-api.test.ts'),
    ).toHaveAttribute('title', 'pnpm vitest run src/ui/sessions-api.test.ts');
    await expect(
      canvas.getByText('Claude Code · build-box · Ada'),
    ).toBeVisible();
    await expect(canvas.getByText('running for 29 min')).toHaveAttribute(
      'title',
      expect.stringMatching(
        /^Queued 12 Mar, \d\d:\d\d\nStarted 12 Mar, \d\d:\d\d$/,
      ),
    );
    await expect(dot(canvasElement)).toHaveClass('fd-pulse');
  },
};

export const WithAProject: Story = {
  name: 'All projects: the project tag',
  args: { job: otherProjectJob, project: undefined, showProject: true },
  play: async ({ canvasElement }) => {
    const tag = canvasElement.querySelector('.fd-job-tag');
    await expect(tag).toHaveTextContent('Docs Site');
    await expect(
      canvasElement.querySelector('.fd-job-card-meta'),
    ).toHaveTextContent('Claude Code · ci-vm · Grace');
  },
};

export const WithALongLastAction: Story = {
  name: 'A long last action is cut to one line',
  args: { job: longActionJob },
  play: async ({ canvasElement }) => {
    const note = canvasElement.querySelector('.fd-job-note');
    await expect(note).toHaveAttribute('title', longActionJob.lastAction);
    await expect(note).toHaveTextContent(longActionJob.lastAction ?? '');
    await expect(canvasElement).toHaveTextContent('running for 1 h 20 min');
  },
};

export const WithoutAction: Story = {
  name: 'No action reported yet: no Last action line',
  args: {
    job: job(1, { state: 'running', startedAt: '2026-03-12T09:31:00Z' }),
  },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).queryByText('Last action')).toBeNull();
    await expect(dot(canvasElement)).toBeNull();
  },
};

export const Cancelling: Story = {
  args: { job: cancellingJob },
  play: async ({ canvasElement }) => {
    const badge = canvasElement.querySelector('[data-tone]');
    await expect(badge).toHaveTextContent('Cancelling…');
    await expect(badge).toHaveAttribute('data-tone', 'danger');
    await expect(dot(canvasElement)).not.toHaveClass('fd-pulse');
  },
};

export const Paused: Story = {
  name: 'Paused on a usage limit',
  args: { job: pausedJob },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText('Paused')).toHaveAttribute(
      'data-tone',
      'warning',
    );
    await expect(canvas.getByText(/^Resumes 12 Mar, \d\d:\d\d$/)).toBeVisible();
    await expect(canvas.getByText('pnpm check')).toHaveClass('fd-job-note');
    await expect(dot(canvasElement)).not.toHaveClass('fd-pulse');
  },
};

export const PausedCancelling: Story = {
  name: 'Paused, being cancelled',
  args: { job: pausedCancellingJob },
  play: async ({ canvasElement }) => {
    const badge = canvasElement.querySelector('[data-tone]');
    await expect(badge).toHaveTextContent('Cancelling…');
    await expect(badge).toHaveAttribute('data-tone', 'danger');
    await expect(within(canvasElement).queryByText(/Resumes/)).toBeNull();
  },
};

export const Washed: Story = {
  name: 'A job that just moved here is washed',
  args: { washed: true },
  play: async ({ canvasElement }) => {
    await expect(canvasElement.querySelector('article')).toHaveClass(
      WASH_CLASS,
    );
  },
};
