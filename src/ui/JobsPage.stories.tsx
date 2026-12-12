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
  jobCards,
  jobRows,
  pill,
  pillTexts,
  strip,
} from './jobs-page-story.ts';
import { JobsPage } from './JobsPage.tsx';
import {
  NO_JOB,
  NO_JOB_HINT,
  NO_JOB_IN_STATE,
  STATE_HINT,
} from './jobs-view.ts';
import { UNREACHABLE_MESSAGE } from './overview-api.ts';
import { rowProject } from './row-title.ts';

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
    await expect(canvas.getByText(STATE_HINT)).toBeVisible();
    await expect(canvasElement.querySelector('.fd-jobs-queue')).toBeNull();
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
    const table = await canvas.findByRole('table', { name: 'Queued' });
    await expect(canvas.getByText('2 queued · 3 running')).toBeVisible();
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

export const HeaderHoldsTheStrip: Story = {
  name: 'The strip, the queue line and the hint sit inside the header',
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findByRole('table', { name: 'Queued' });
    const header = canvasElement.querySelector<HTMLElement>('.fd-page-header');
    if (header === null) throw new Error('No page header');
    const inside = within(header);
    await expect(inside.getByRole('group', { name: 'States' })).toBeVisible();
    await expect(
      inside.getByText('2 queued · oldest waiting 12 min'),
    ).toBeVisible();
    await expect(inside.getByText(STATE_HINT)).toBeVisible();
    await expect(
      inside.getByText('1 finished · 1 failed · 1 cancelled'),
    ).toBeVisible();
  },
};

export const RunningCards: Story = {
  name: 'Running jobs are cards',
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findByRole('table', { name: 'Queued' });
    const cards = jobCards(canvasElement);
    await expect(cards).toHaveLength(3);
    const card = within(cards[0] ?? canvasElement);
    await expect(
      card.getByRole('link', {
        name: 'Build Group sessions by day (#43)',
      }),
    ).toHaveAttribute('href', '/jobs/3?project=example-app');
    await expect(card.getByText('Running')).toBeVisible();
    await expect(card.getByText('Last action')).toBeVisible();
    await expect(
      card.getByText('pnpm vitest run src/ui/sessions-api.test.ts'),
    ).toBeVisible();
    await expect(card.getByText('Claude Code · build-box · Ada')).toBeVisible();
    await expect(card.getByText('running for 29 min')).toBeVisible();
    await expect(
      canvas.queryByRole('table', { name: 'Running jobs' }),
    ).toBeNull();
  },
};

export const CardWithoutAction: Story = {
  name: 'A running job with no action yet has no Last action line',
  args: {
    loadJobs: filteringLoader([
      job(1, {
        state: 'running',
        startedAt: '2026-03-12T09:31:00Z',
        runner: 'build-box',
      }),
    ]),
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findByRole('heading', { level: 2, name: /^Running/ });
    await expect(jobCards(canvasElement)).toHaveLength(1);
    await expect(canvas.queryByText('Last action')).toBeNull();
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
    const table = await canvas.findByRole('table', { name: 'Queued' });
    const column = columns(table).indexOf('Started by');
    const startedBy = jobRows(table).map(
      (row) => row.children[column]?.textContent,
    );
    await expect(startedBy).toEqual(['Automatic', '—']);
  },
};

export const AllProjects: Story = {
  name: 'All projects: the project under each title',
  args: { loadJobs: filteringLoader([otherProjectJob, ...someJobs]) },
  parameters: { path: '/jobs' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const table = await canvas.findByRole('table', { name: 'Queued' });
    await expect(columns(table)).toEqual([
      'Issue',
      'State',
      'Agent',
      'Runner',
      'Started by',
      'When',
    ]);
    for (const row of jobRows(table)) {
      await expect(rowProject(row)).not.toBeNull();
    }
    const [card] = jobCards(canvasElement);
    await expect(card).toHaveTextContent('Docs Site');
    await expect(
      within(canvasElement).getByRole('link', {
        name: 'Build Add a search box (#12)',
      }),
    ).toHaveAttribute('href', '/jobs/9');
    await expect(within(table).getAllByText('Example App')).not.toHaveLength(0);
  },
};

export const NothingQueued: Story = {
  name: 'Nothing queued: no queue line, the header keeps its height',
  args: { loadJobs: filteringLoader(someJobs.slice(2)) },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findByRole('heading', { level: 2, name: /^Running/ });
    await expect(canvasElement.querySelector('.fd-jobs-queue')).toBeNull();
    await expect(canvas.queryByText(/oldest waiting/)).toBeNull();
    await expect(canvas.getByText(STATE_HINT)).toBeVisible();
  },
};
