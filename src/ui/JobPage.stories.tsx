import type { Decorator, Meta, StoryObj } from '@storybook/react-vite';
import type { ReactElement } from 'react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import {
  JOB_NOW,
  answering,
  arrivingEvents,
  cancelledJob,
  endingEvents,
  eventsByRun,
  eventsOf,
  failedJob,
  failedRun,
  finishedJob,
  finishedRun,
  jobLoaderOf,
  okView,
  pendingJob,
  queuedJobView,
  run,
  runningJob,
  someEvents,
  waitingForLabelsJobView,
  waitingJobView,
} from './job-fixtures.ts';
import { JobPage } from './JobPage.tsx';
import { UNREACHABLE_MESSAGE } from './overview-api.ts';

function Address(): ReactElement {
  const { pathname, search } = useLocation();
  return <output aria-label="Address">{`${pathname}${search}`}</output>;
}

const atPath: Decorator = (Story, { parameters }) => (
  <MemoryRouter
    initialEntries={[
      typeof parameters['path'] === 'string'
        ? parameters['path']
        : '/jobs/3?project=example-app',
    ]}
  >
    <Routes>
      <Route path="/jobs/:id" element={<Story />} />
    </Routes>
    <Address />
  </MemoryRouter>
);

const meta = {
  component: JobPage,
  args: {
    loadJob: jobLoaderOf(okView(runningJob, [run(3)])),
    loadRunEvents: eventsOf(someEvents, false),
    cancelJob: answering({ ...runningJob, cancelRequested: true }),
    rerunJob: answering(runningJob),
    now: JOB_NOW,
  },
  decorators: [atPath],
} satisfies Meta<typeof JobPage>;

export default meta;

type Story = StoryObj<typeof meta>;

function log(canvasElement: HTMLElement): HTMLElement {
  return within(canvasElement).getByRole('log', { name: 'Output' });
}

function facts(canvasElement: HTMLElement): string {
  return canvasElement.querySelector('.fd-job-facts')?.textContent ?? '';
}

export const Queued: Story = {
  args: { loadJob: jobLoaderOf(okView(queuedJobView)) },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(
      await canvas.findByRole('heading', { level: 1 }),
    ).toHaveTextContent('Build Export the board as CSV (#41)');
    await expect(
      canvas.getByRole('link', { name: 'Export the board as CSV (#41)' }),
    ).toHaveAttribute('href', '/features/41?project=example-app');
    await expect(canvas.getByRole('link', { name: '← Jobs' })).toHaveAttribute(
      'href',
      '/jobs?project=example-app',
    );
    await expect(
      canvas.getByText('Queued', { selector: '[data-tone]' }),
    ).toBeVisible();
    await expect(
      canvas.getByText(/Claude Code · Example App · started by Ada ·/),
    ).toBeVisible();
    await expect(canvas.getByRole('button', { name: 'Cancel' })).toBeVisible();
    await expect(canvas.getByText('No output yet.')).toBeVisible();
    await expect(facts(canvasElement)).not.toContain('Exit code');
  },
};

export const StartedAutomatically: Story = {
  args: {
    loadJob: jobLoaderOf(
      okView({ ...queuedJobView, auto: true, createdBy: null }),
    ),
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(
      await canvas.findByText(
        /Claude Code · Example App · started automatically ·/,
      ),
    ).toBeVisible();
    await expect(canvas.queryByText(/started by/)).toBeNull();
  },
};

export const WaitingForAgent: Story = {
  args: { loadJob: jobLoaderOf(okView(waitingJobView)) },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(
      await canvas.findByText('Waiting for a runner with codex.'),
    ).toBeVisible();
    await expect(canvas.getByText(/^Codex · Example App/)).toBeVisible();
  },
};

export const WaitingForLabels: Story = {
  args: { loadJob: jobLoaderOf(okView(waitingForLabelsJobView)) },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(
      await canvas.findByText(
        'Waiting for a runner with the labels gpu, linux.',
      ),
    ).toBeVisible();
  },
};

export const RunningLive: Story = {
  args: { loadRunEvents: arrivingEvents(endingEvents, 3), eventsPollMs: 100 },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(
      await canvas.findByText('Running', { selector: '[data-tone]' }),
    ).toBeVisible();
    await waitFor(() =>
      expect(log(canvasElement)).toHaveTextContent(
        'Read docs/agents/factory.yml',
      ),
    );
    await waitFor(
      () =>
        expect(log(canvasElement)).toHaveTextContent(
          'pnpm vitest run src/ui/sessions-api.test.ts',
        ),
      { timeout: 1000 },
    );
    await expect(facts(canvasElement)).toContain('Duration29 min');
  },
};

export const FinishedWithResult: Story = {
  args: {
    loadJob: jobLoaderOf(okView(finishedJob, [finishedRun])),
    loadRunEvents: eventsOf(endingEvents),
  },
  parameters: { path: '/jobs/6' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(await canvas.findByText('Finished')).toBeVisible();
    await expect(canvas.getByRole('heading', { name: 'Result' })).toBeVisible();
    await expect(canvasElement.querySelector('.fd-markdown p')?.innerHTML).toBe(
      'Opened the pull request #52.<br>The checks pass.',
    );
    await expect(facts(canvasElement)).toContain('Exit code0');
    await expect(
      canvas.getByRole('button', { name: 'Run again' }),
    ).toBeVisible();
    await expect(canvas.queryByRole('button', { name: 'Cancel' })).toBeNull();
    await waitFor(() =>
      expect(log(canvasElement)).toHaveTextContent('pnpm check failed'),
    );
  },
};

export const FailedWithReason: Story = {
  args: {
    loadJob: jobLoaderOf(okView(failedJob, [failedRun])),
    loadRunEvents: eventsOf([]),
  },
  parameters: { path: '/jobs/7' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(
      await canvas.findByRole('heading', { level: 1 }),
    ).toHaveTextContent('Build #47');
    await expect(canvas.getByText('Failed')).toBeVisible();
    await expect(facts(canvasElement)).toContain(
      'ReasonThe agent exited with code 1',
    );
    await expect(await canvas.findByText('No output.')).toBeVisible();
  },
};

export const Cancelled: Story = {
  args: { loadJob: jobLoaderOf(okView(cancelledJob)) },
  parameters: { path: '/jobs/8' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(await canvas.findByText('Cancelled')).toBeVisible();
    await expect(canvas.getByText(/started by —/)).toBeVisible();
    await expect(facts(canvasElement)).toContain('ReasonCancelled by Grace');
    await expect(canvas.getByText('No output.')).toBeVisible();
  },
};

export const SeveralRuns: Story = {
  args: {
    loadJob: jobLoaderOf(
      okView(runningJob, [
        { ...failedRun, id: 21, attempt: 1 },
        run(22, { attempt: 2 }),
      ]),
    ),
    loadRunEvents: eventsByRun({
      21: someEvents.slice(0, 2),
      22: endingEvents,
    }),
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const second = await canvas.findByRole('tab', { name: 'Run 2' });
    await expect(second).toHaveAttribute('aria-selected', 'true');
    await waitFor(() =>
      expect(log(canvasElement)).toHaveTextContent('Opened the pull request'),
    );
    second.focus();
    await userEvent.keyboard('{ArrowLeft}');
    await waitFor(() =>
      expect(canvas.getByRole('tab', { name: 'Run 1' })).toHaveAttribute(
        'aria-selected',
        'true',
      ),
    );
    await expect(
      canvas.getByRole('status', { name: 'Address' }),
    ).toHaveTextContent('/jobs/3?project=example-app&run=1');
    await waitFor(() =>
      expect(log(canvasElement)).not.toHaveTextContent(
        'Opened the pull request',
      ),
    );
  },
};

export const QueuedAgainAfterRun: Story = {
  args: {
    loadJob: jobLoaderOf(
      okView({ ...queuedJobView, id: 3, runner: null }, [failedRun]),
    ),
    loadRunEvents: eventsOf(someEvents),
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(
      await canvas.findByRole('tab', { name: 'Run 2' }),
    ).toHaveAttribute('aria-selected', 'true');
    await expect(canvas.getByText('No output yet.')).toBeVisible();
    const text = facts(canvasElement);
    await expect(text).toContain('Runner—');
    await expect(text).toContain('Started—');
    await expect(text).toContain('Duration—');
    await expect(text).not.toContain('Exit code');
    await expect(text).not.toContain('Reason');
  },
};

export const Loading: Story = {
  args: { loadJob: pendingJob() },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(
      canvas.getAllByRole('status', { name: 'Loading' }),
    ).toHaveLength(2);
    await expect(canvas.getByRole('link', { name: '← Jobs' })).toBeVisible();
  },
};

export const Unreachable: Story = {
  args: {
    loadJob: jobLoaderOf({ status: 'unreachable', refreshSeconds: 10 }),
  },
  play: async ({ canvasElement }) => {
    await expect(
      await within(canvasElement).findByText(UNREACHABLE_MESSAGE),
    ).toBeVisible();
  },
};

export const NotFound: Story = {
  args: { loadJob: jobLoaderOf({ status: 'not-found', refreshSeconds: 60 }) },
  play: async ({ canvasElement }) => {
    await expect(
      await within(canvasElement).findByText('Job not found.'),
    ).toBeVisible();
  },
};

export const NotAnId: Story = {
  args: { loadJob: pendingJob() },
  parameters: { path: '/jobs/abc' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText('Job not found.')).toBeVisible();
    await expect(canvas.getByRole('link', { name: '← Jobs' })).toHaveAttribute(
      'href',
      '/jobs',
    );
  },
};
