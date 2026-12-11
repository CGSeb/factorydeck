import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, within } from 'storybook/test';
import {
  JOBS_NOW,
  countsOf,
  filteringLoader,
  job,
  jobsLoaderOf,
  otherProjectJob,
  pendingJobs,
  someJobs,
} from './jobs-fixtures.ts';
import {
  atJobsPath,
  columns,
  jobRows,
  pill,
  pillTexts,
  strip,
} from './jobs-page-story.ts';
import { JobsPage } from './JobsPage.tsx';
import { NO_JOB, NO_JOB_HINT, NO_JOB_IN_STATE } from './jobs-view.ts';
import { UNREACHABLE_MESSAGE } from './overview-api.ts';

const meta = {
  component: JobsPage,
  args: {
    loadJobs: filteringLoader(someJobs),
    now: JOBS_NOW,
  },
  decorators: [atJobsPath],
} satisfies Meta<typeof JobsPage>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Loading: Story = {
  args: { loadJobs: pendingJobs() },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(
      canvas.getByRole('heading', { level: 1, name: 'Jobs' }),
    ).toBeVisible();
    await expect(canvas.getByRole('status', { name: 'Loading' })).toBeVisible();
    await expect(canvas.queryByText('Loading…')).toBeNull();
    await expect(
      canvasElement.querySelector('.fd-page-summary .fd-skeleton-text'),
    ).not.toBeNull();
    await expect(
      canvasElement.querySelectorAll('.fd-group-strip-count-skeleton'),
    ).toHaveLength(3);
    await expect(
      canvasElement.querySelectorAll('.fd-jobs-skeleton-group'),
    ).toHaveLength(2);
    await expect(pillTexts(canvasElement)).toEqual([
      'Queued',
      'Running',
      'Ended',
    ]);
    await expect(
      within(strip(canvasElement)).queryByRole('button', { pressed: true }),
    ).toBeNull();
    await expect(canvas.queryByRole('table')).toBeNull();
  },
};

export const Empty: Story = {
  args: { loadJobs: jobsLoaderOf(countsOf([])) },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(await canvas.findByText(NO_JOB)).toBeVisible();
    await expect(canvas.getByText(NO_JOB_HINT)).toBeVisible();
    await expect(canvas.getByText('0 queued · 0 running')).toBeVisible();
    await expect(pillTexts(canvasElement)).toEqual([
      'Queued0',
      'Running0',
      'Ended0',
    ]);
    await expect(canvas.queryByRole('table')).toBeNull();
  },
};

export const UnknownProject: Story = {
  args: { loadJobs: jobsLoaderOf(countsOf([])) },
  parameters: { path: '/jobs?project=no-such-project' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(await canvas.findByText(NO_JOB)).toBeVisible();
    await expect(canvas.getByText(NO_JOB_HINT)).toBeVisible();
  },
};

export const NoJobInThisState: Story = {
  name: 'A selected state with no job',
  args: {
    loadJobs: jobsLoaderOf({ ...countsOf(someJobs.slice(5)), jobs: [] }),
  },
  parameters: { path: '/jobs?project=example-app&state=queued' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(await canvas.findByText(NO_JOB_IN_STATE)).toBeVisible();
    await expect(pill(canvasElement, /^Queued/)).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    await expect(pill(canvasElement, /^Queued/)).toHaveTextContent('Queued0');
    await expect(canvas.queryByRole('table')).toBeNull();
  },
};

export const Unreachable: Story = {
  args: {
    loadJobs: jobsLoaderOf({ status: 'unreachable', refreshSeconds: 10 }),
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(await canvas.findByText(UNREACHABLE_MESSAGE)).toBeVisible();
    await expect(pillTexts(canvasElement)).toEqual([
      'Queued',
      'Running',
      'Ended',
    ]);
  },
};

export const OneProject: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const table = await canvas.findByRole('table', { name: 'Jobs' });
    await expect(canvas.getByText('2 queued · 3 running')).toBeVisible();
    await expect(
      canvas.getByText('2 queued · oldest waiting 12 min'),
    ).toBeVisible();
    await expect(columns(table)).toEqual([
      'Issue',
      'State',
      'Agent',
      'Runner',
      'Started by',
      'When',
    ]);
    await expect(
      within(table).getByRole('link', {
        name: 'Build Export the board as CSV (#41)',
      }),
    ).toHaveAttribute('href', '/jobs/1?project=example-app');
  },
};

export const AutomaticJob: Story = {
  args: {
    loadJobs: filteringLoader([
      job(1, { auto: true, createdBy: null }),
      job(2, { createdBy: null }),
    ]),
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const table = await canvas.findByRole('table', { name: 'Jobs' });
    const column = columns(table).indexOf('Started by');
    const startedBy = jobRows(table).map(
      (row) => row.children[column]?.textContent,
    );
    await expect(startedBy).toEqual(['Automatic', '—']);
  },
};

export const AllProjects: Story = {
  name: 'All projects: the project column',
  args: { loadJobs: filteringLoader([otherProjectJob, ...someJobs]) },
  parameters: { path: '/jobs' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const table = await canvas.findByRole('table', { name: 'Jobs' });
    await expect(columns(table)).toEqual([
      'Issue',
      'Project',
      'State',
      'Agent',
      'Runner',
      'Started by',
      'When',
    ]);
    const running = jobRows(table).find((row) =>
      row.textContent.includes('Add a search box'),
    );
    await expect(running).toHaveTextContent('Docs Site');
    await expect(
      within(table).getByRole('link', { name: 'Build Add a search box (#12)' }),
    ).toHaveAttribute('href', '/jobs/9');
  },
};

export const NothingQueued: Story = {
  name: 'Nothing queued: the queue line keeps its height',
  args: { loadJobs: filteringLoader(someJobs.slice(2)) },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findByRole('table', { name: 'Jobs' });
    const line = canvasElement.querySelector('.fd-jobs-queue');
    await expect(line).toHaveAttribute('aria-hidden', 'true');
    await expect(canvas.queryByText(/oldest waiting/)).toBeNull();
  },
};
