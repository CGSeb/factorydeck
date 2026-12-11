import type { Decorator, Meta, StoryObj } from '@storybook/react-vite';
import { MemoryRouter, Route, Routes } from 'react-router';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import {
  JOB_NOW,
  answering,
  arrivingEvents,
  event,
  eventsOf,
  finishedJob,
  finishedRun,
  jobLoaderOf,
  okView,
  refusing,
  run,
  runningJob,
  someEvents,
} from './job-fixtures.ts';
import { JobPage } from './JobPage.tsx';

const atPath: Decorator = (Story, { parameters }) => (
  <MemoryRouter
    initialEntries={[
      typeof parameters['path'] === 'string' ? parameters['path'] : '/jobs/3',
    ]}
  >
    <Routes>
      <Route path="/jobs/:id" element={<Story />} />
    </Routes>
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

export const CancelPrompt: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(
      await canvas.findByRole('button', { name: 'Cancel' }),
    );
    const dialog = canvas.getByRole('alertdialog', {
      name: 'Cancel this job?',
    });
    await expect(
      within(dialog).getByRole('button', { name: 'Keep it' }),
    ).toHaveFocus();
    await expect(canvas.queryByRole('button', { name: 'Cancel' })).toBeNull();
    await expect(dialog).toHaveTextContent(
      'A running agent is stopped. Its branch and pull request stay as they are.',
    );
    await userEvent.click(
      within(dialog).getByRole('button', { name: 'Keep it' }),
    );
    await expect(canvas.queryByRole('alertdialog')).toBeNull();
    await expect(canvas.getByRole('button', { name: 'Cancel' })).toHaveFocus();
    await userEvent.click(canvas.getByRole('button', { name: 'Cancel' }));
    await userEvent.click(
      within(canvas.getByRole('alertdialog')).getByRole('button', {
        name: 'Cancel job',
      }),
    );
    await waitFor(() => expect(canvas.queryByRole('alertdialog')).toBeNull());
    await expect(canvas.getByText('Cancelling…')).toBeVisible();
    await expect(canvas.queryByRole('button', { name: 'Cancel' })).toBeNull();
  },
};

export const CancelAfterItEnded: Story = {
  args: { cancelJob: refusing('This job has already ended') },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(
      await canvas.findByRole('button', { name: 'Cancel' }),
    );
    await userEvent.click(
      within(canvas.getByRole('alertdialog')).getByRole('button', {
        name: 'Cancel job',
      }),
    );
    await expect(await canvas.findByRole('alert')).toHaveTextContent(
      'This job has already ended',
    );
    await expect(canvas.queryByRole('alertdialog')).toBeNull();
  },
};

export const RefusedRunAgain: Story = {
  args: {
    loadJob: jobLoaderOf(okView(finishedJob, [finishedRun])),
    loadRunEvents: eventsOf(someEvents),
    rerunJob: refusing('Issue #46 already has a job', 9),
  },
  parameters: { path: '/jobs/6' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(
      await canvas.findByRole('button', { name: 'Run again' }),
    );
    const alert = await canvas.findByRole('alert');
    await expect(alert).toHaveTextContent('Issue #46 already has a job');
    await expect(
      within(alert).getByRole('link', { name: 'Open its job' }),
    ).toHaveAttribute('href', '/jobs/9');
  },
};

const manyEvents = Array.from({ length: 42 }, (_, index) =>
  event(
    index + 1,
    index % 3 === 0 ? 'action' : 'text',
    `Line ${String(index + 1)}`,
  ),
);

export const ScrolledUp: Story = {
  args: { loadRunEvents: arrivingEvents(manyEvents, 40), eventsPollMs: 100 },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const log = await canvas.findByRole('log', { name: 'Output' });
    await waitFor(() => expect(log).toHaveTextContent('Line 40'));
    Object.defineProperty(log, 'scrollHeight', {
      configurable: true,
      value: 2000,
    });
    Object.defineProperty(log, 'clientHeight', {
      configurable: true,
      value: 480,
    });
    log.scrollTop = 0;
    log.dispatchEvent(new Event('scroll'));
    const button = await canvas.findByRole(
      'button',
      { name: 'New output ↓' },
      { timeout: 1000 },
    );
    await expect(log).toHaveTextContent('Line 41');
    await expect(log.scrollTop).toBe(0);
    await userEvent.click(button);
    await expect(
      canvas.queryByRole('button', { name: 'New output ↓' }),
    ).toBeNull();
  },
};
