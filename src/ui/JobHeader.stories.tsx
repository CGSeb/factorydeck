import type { Meta, StoryObj } from '@storybook/react-vite';
import { MemoryRouter } from 'react-router';
import { expect, fn, userEvent, within } from 'storybook/test';
import { JOB_NOW, pausedJobView, run, runningJob } from './job-fixtures.ts';
import { JobHeader } from './JobHeader.tsx';

const meta = {
  component: JobHeader,
  args: {
    job: runningJob,
    runs: [run(3)],
    run: run(3),
    fixedNow: JOB_NOW,
    project: undefined,
    actions: {
      confirming: false,
      busy: undefined,
      message: undefined,
      ask: fn(),
      keep: fn(),
      confirm: fn(),
      rerun: fn(),
    },
  },
  decorators: [
    (Story) => (
      <MemoryRouter>
        <Story />
      </MemoryRouter>
    ),
  ],
} satisfies Meta<typeof JobHeader>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Running: Story = {
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    const header = canvasElement.querySelector<HTMLElement>('.fd-page-header');
    await expect(header).toHaveAttribute('data-sticky', 'false');
    const inside = within(header ?? canvasElement);
    await expect(
      inside.getByRole('list', { name: 'Life of the job' }),
    ).toBeVisible();
    await expect(
      [...canvasElement.querySelectorAll('.fd-job-facts dt')].map(
        (term) => term.textContent,
      ),
    ).toEqual(['Runner', 'Started', 'Ended', 'Duration', 'Waited', 'Tokens']);
    await userEvent.click(canvas.getByRole('button', { name: 'Cancel' }));
    await expect(args.actions.ask).toHaveBeenCalled();
  },
};

export const Title: Story = {
  play: async ({ canvasElement }) => {
    const title = within(canvasElement).getByRole('heading', { level: 1 });
    await expect(title).toHaveTextContent('Build Group sessions by day (#43)');
    await expect(
      within(title).getByRole('link', { name: 'Group sessions by day' }),
    ).toHaveAttribute('href', '/features/43?project=example-app');
  },
};

export const Confirming: Story = {
  args: {
    actions: {
      confirming: true,
      busy: undefined,
      message: undefined,
      ask: fn(),
      keep: fn(),
      confirm: fn(),
      rerun: fn(),
    },
  },
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    const prompt = canvas.getByRole('alertdialog', {
      name: 'Cancel this job?',
    });
    await expect(prompt.closest('.fd-page-header')).not.toBeNull();
    await expect(canvas.queryByRole('button', { name: 'Cancel' })).toBeNull();
    await userEvent.click(
      within(prompt).getByRole('button', { name: 'Cancel job' }),
    );
    await expect(args.actions.confirm).toHaveBeenCalled();
    await userEvent.click(
      within(prompt).getByRole('button', { name: 'Keep it' }),
    );
    await expect(args.actions.keep).toHaveBeenCalled();
  },
};

export const Paused: Story = {
  args: { job: pausedJobView },
  play: async ({ canvasElement }) => {
    const line = within(canvasElement).getByText(/^Paused on a usage limit/);
    const figures = canvasElement.querySelector('.fd-job-facts');
    await expect(line.closest('.fd-page-header')).not.toBeNull();
    await expect(
      figures === null
        ? 0
        : line.compareDocumentPosition(figures) &
            Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
  },
};
