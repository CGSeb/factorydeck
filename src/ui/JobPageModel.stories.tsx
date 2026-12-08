import type { Meta, StoryObj } from '@storybook/react-vite';
import { MemoryRouter, Route, Routes } from 'react-router';
import { expect, within } from 'storybook/test';
import {
  JOB_NOW,
  answering,
  eventsOf,
  jobLoaderOf,
  okView,
  queuedJobView,
} from './job-fixtures.ts';
import { JobPage } from './JobPage.tsx';

const job = {
  ...queuedJobView,
  id: 3,
  model: 'opus',
  effort: 'medium' as const,
};

const meta = {
  title: 'JobPage/Model',
  component: JobPage,
  args: {
    loadJob: jobLoaderOf(okView(job)),
    loadRunEvents: eventsOf([], false),
    cancelJob: answering(job),
    rerunJob: answering(job),
    now: JOB_NOW,
  },
  decorators: [
    (Story) => (
      <MemoryRouter initialEntries={['/jobs/3?project=example-app']}>
        <Routes>
          <Route path="/jobs/:id" element={<Story />} />
        </Routes>
      </MemoryRouter>
    ),
  ],
} satisfies Meta<typeof JobPage>;

export default meta;

type Story = StoryObj<typeof meta>;

export const ModelAndEffort: Story = {
  name: 'The line names the model and the effort the job asked for',
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(
      await canvas.findByText(
        /^Claude Code · opus · medium · Example App · started by Ada ·/,
      ),
    ).toBeVisible();
  },
};
