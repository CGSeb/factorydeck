import type { Meta, StoryObj } from '@storybook/react-vite';
import { MemoryRouter, Route, Routes } from 'react-router';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import {
  JOB_NOW,
  answering,
  eventsByRun,
  failedRun,
  finishedJob,
  jobLoaderOf,
  okView,
  run,
} from './job-fixtures.ts';
import { buildStepEvents, plainEvents } from './job-step-fixtures.ts';
import { JobPage } from './JobPage.tsx';

const meta = {
  component: JobPage,
  args: {
    loadJob: jobLoaderOf(
      okView(finishedJob, [
        { ...failedRun, id: 21, attempt: 1 },
        run(22, {
          attempt: 2,
          endedAt: '2026-03-12T09:50:00Z',
          outcome: 'succeeded',
        }),
      ]),
    ),
    loadRunEvents: eventsByRun({ 21: plainEvents, 22: buildStepEvents }),
    cancelJob: answering(finishedJob),
    rerunJob: answering(finishedJob),
    now: JOB_NOW,
  },
  decorators: [
    (Story) => (
      <MemoryRouter initialEntries={['/jobs/6']}>
        <Routes>
          <Route path="/jobs/:id" element={<Story />} />
        </Routes>
      </MemoryRouter>
    ),
  ],
} satisfies Meta<typeof JobPage>;

export default meta;

type Story = StoryObj<typeof meta>;

function steps(canvasElement: HTMLElement): HTMLElement {
  return within(canvasElement).getByRole('navigation', { name: 'Steps' });
}

export const StepsOfEachRun: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const second = await canvas.findByRole('tab', { name: 'Run 2' });
    await waitFor(() =>
      expect(steps(canvasElement)).toHaveTextContent('shipper · #12'),
    );
    const scroller = steps(canvasElement).querySelector('.fd-job-steps-scroll');
    if (scroller !== null) scroller.scrollTop = scroller.scrollHeight;
    second.focus();
    await userEvent.keyboard('{ArrowLeft}');
    await waitFor(() =>
      expect(steps(canvasElement)).toHaveTextContent('No steps.'),
    );
    await userEvent.click(second);
    await waitFor(() =>
      expect(steps(canvasElement)).toHaveTextContent('Agent started'),
    );
    await expect(
      steps(canvasElement).querySelector('.fd-job-steps-scroll')?.scrollTop,
    ).toBe(0);
  },
};
