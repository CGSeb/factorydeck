import type { Meta, StoryObj } from '@storybook/react-vite';
import { MemoryRouter, Route, Routes } from 'react-router';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import {
  JOB_NOW,
  answering,
  eventsOf,
  jobLoaderOf,
  okView,
  pausedJobView,
  run,
  someEvents,
} from './job-fixtures.ts';
import { JobPage } from './JobPage.tsx';

const cancelling = { ...pausedJobView, cancelRequested: true };

const meta = {
  component: JobPage,
  args: {
    loadJob: jobLoaderOf(okView(pausedJobView, [run(3)])),
    loadRunEvents: eventsOf(someEvents, false),
    cancelJob: answering(cancelling),
    rerunJob: answering(pausedJobView),
    now: JOB_NOW,
  },
  decorators: [
    (Story) => (
      <MemoryRouter initialEntries={['/jobs/21']}>
        <Routes>
          <Route path="/jobs/:id" element={<Story />} />
        </Routes>
      </MemoryRouter>
    ),
  ],
} satisfies Meta<typeof JobPage>;

export default meta;

type Story = StoryObj<typeof meta>;

const PAUSED_LINE = /^Paused on a usage limit\. Resumes 12 Mar, \d\d:\d\d\.$/;

export const PausedJob: Story = {
  name: 'Paused on a usage limit',
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const line = await canvas.findByText(PAUSED_LINE);
    await expect(line).toHaveClass('fd-job-waiting-line');
    const details = canvas.getByRole('region', { name: 'Details' });
    await expect(details.firstElementChild?.nextElementSibling).toBe(line);
    const life = within(details).getByRole('list', { name: 'Life of the job' });
    await expect(line.compareDocumentPosition(life)).toBe(
      Node.DOCUMENT_POSITION_FOLLOWING,
    );
    const steps = [...life.querySelectorAll('li')].map(
      (step) => step.querySelector('.fd-job-life-time')?.textContent,
    );
    await expect(steps[1]).toMatch(/^run \d · since 12 Mar, \d\d:\d\d · /);
    await expect(steps[2]).toBe('not yet');
    const badge = canvasElement.querySelector(
      '.fd-job-line-summary [data-tone]',
    );
    await expect(badge).toHaveTextContent('Paused');
    await expect(badge).toHaveAttribute('data-tone', 'warning');
  },
};

export const CancelPausedJob: Story = {
  name: 'Cancel a paused job',
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findByText(PAUSED_LINE);
    await userEvent.click(canvas.getByRole('button', { name: 'Cancel' }));
    const dialog = canvas.getByRole('alertdialog', {
      name: 'Cancel this job?',
    });
    await expect(dialog).toHaveTextContent(
      'A running agent is stopped. Its branch and pull request stay as they are.',
    );
    await userEvent.click(
      within(dialog).getByRole('button', { name: 'Cancel job' }),
    );
    await waitFor(() => expect(canvas.queryByRole('alertdialog')).toBeNull());
    await expect(canvas.getByText('Cancelling…')).toBeVisible();
    await expect(canvas.queryByText(/Paused on a usage limit/)).toBeNull();
  },
};

export const PausedJobCancelling: Story = {
  name: 'Paused job with a cancel requested',
  args: { loadJob: jobLoaderOf(okView(cancelling, [run(3)])) },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(await canvas.findByText('Cancelling…')).toBeVisible();
    await expect(canvas.queryByText(/Paused on a usage limit/)).toBeNull();
    await expect(canvas.queryByText(/Resumes/)).toBeNull();
  },
};
