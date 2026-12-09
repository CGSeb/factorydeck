import type { Meta, StoryObj } from '@storybook/react-vite';
import { MemoryRouter, Route, Routes } from 'react-router';
import { expect, within } from 'storybook/test';
import {
  JOB_NOW,
  answering,
  heldJobView,
  eventsOf,
  someEvents,
  jobLoaderOf,
  okView,
  waitingForJiraJobView,
  waitingForProjectJobView,
  waitingForTrackerJobView,
} from './job-fixtures.ts';
import { JobPage } from './JobPage.tsx';

const meta = {
  component: JobPage,
  args: {
    loadJob: jobLoaderOf(okView(waitingForProjectJobView)),
    loadRunEvents: eventsOf(someEvents, false),
    cancelJob: answering(waitingForProjectJobView),
    rerunJob: answering(waitingForProjectJobView),
    now: JOB_NOW,
  },
  decorators: [
    (Story) => (
      <MemoryRouter initialEntries={['/jobs/8']}>
        <Routes>
          <Route path="/jobs/:id" element={<Story />} />
        </Routes>
      </MemoryRouter>
    ),
  ],
} satisfies Meta<typeof JobPage>;

export default meta;

type Story = StoryObj<typeof meta>;

export const WaitingForProject: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(
      await canvas.findByText('Waiting for a runner that takes Example App.'),
    ).toBeVisible();
  },
};

export const WaitingForTracker: Story = {
  name: 'Queued, waiting for a runner with a Linear API key',
  args: { loadJob: jobLoaderOf(okView(waitingForTrackerJobView)) },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(
      await canvas.findByText('Waiting for a runner with a Linear API key.'),
    ).toBeVisible();
    await expect(canvas.queryByText(/with the labels/)).toBeNull();
  },
};

export const WaitingForJira: Story = {
  name: 'Queued, waiting for a runner with a Jira API token',
  args: { loadJob: jobLoaderOf(okView(waitingForJiraJobView)) },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(
      await canvas.findByText('Waiting for a runner with a Jira API token.'),
    ).toBeVisible();
    await expect(canvas.queryByText(/with the labels/)).toBeNull();
  },
};

export const HeldJob: Story = {
  name: 'Queued, waiting on issues',
  args: { loadJob: jobLoaderOf(okView(heldJobView)) },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const shown = await canvas.findByText('Waiting on #12 +1.');
    await expect(shown).toHaveAttribute('aria-hidden', 'true');
    await expect(
      canvas.getByText('Waiting on issue 12 and 1 more.'),
    ).toHaveClass('fd-visually-hidden');
    await expect(canvas.queryByText(/Waiting for a runner/)).toBeNull();
    await expect(shown.closest('a')).toBeNull();
  },
};
