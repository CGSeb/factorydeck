import type { Decorator, Meta, StoryObj } from '@storybook/react-vite';
import type { ReactElement } from 'react';
import { MemoryRouter, useLocation } from 'react-router';
import { expect, fn, userEvent, waitFor, within } from 'storybook/test';
import {
  JOBS_NOW,
  countsOf,
  filteringLoader,
  job,
  jobsLoaderOf,
  manyJobs,
  otherProjectJob,
  pendingJobs,
  someJobs,
} from './jobs-fixtures.ts';
import { JobsPage } from './JobsPage.tsx';
import {
  LIMIT_LINE,
  NO_JOB,
  NO_JOB_HINT,
  NO_JOB_IN_STATE,
} from './jobs-view.ts';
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
        : '/jobs?project=example-app',
    ]}
  >
    <Story />
    <Address />
  </MemoryRouter>
);

const meta = {
  component: JobsPage,
  args: {
    loadJobs: filteringLoader(someJobs),
    now: JOBS_NOW,
  },
  decorators: [atPath],
} satisfies Meta<typeof JobsPage>;

export default meta;

type Story = StoryObj<typeof meta>;

function address(canvasElement: HTMLElement): HTMLElement {
  return within(canvasElement).getByRole('status', { name: 'Address' });
}

function pill(canvasElement: HTMLElement, name: RegExp): HTMLElement {
  const group = within(canvasElement).getByRole('group', { name: 'State' });
  return within(group).getByRole('button', { name });
}

export const Loading: Story = {
  args: { loadJobs: pendingJobs() },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(
      canvas.getByRole('heading', { level: 1, name: 'Jobs' }),
    ).toBeVisible();
    await expect(canvas.getByText('Loading…')).toBeVisible();
    await expect(
      canvasElement.querySelector('.fd-page-summary[aria-hidden="true"]'),
    ).not.toBeNull();
    await expect(pill(canvasElement, /^All$/)).toHaveAttribute(
      'aria-pressed',
      'true',
    );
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
  },
};

export const Unreachable: Story = {
  args: {
    loadJobs: jobsLoaderOf({ status: 'unreachable', refreshSeconds: 10 }),
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(await canvas.findByText(UNREACHABLE_MESSAGE)).toBeVisible();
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
    await expect(
      within(table)
        .getAllByRole('columnheader')
        .map((cell) => cell.textContent),
    ).toEqual(['Issue', 'State', 'Agent', 'Runner', 'Started by', 'When']);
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
    const column = within(table)
      .getAllByRole('columnheader')
      .findIndex((cell) => cell.textContent === 'Started by');
    const startedBy = within(table)
      .getAllByRole('row')
      .slice(1)
      .map((row) => row.children[column]?.textContent);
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
    await expect(
      within(table)
        .getAllByRole('columnheader')
        .map((cell) => cell.textContent),
    ).toEqual([
      'Issue',
      'Project',
      'State',
      'Agent',
      'Runner',
      'Started by',
      'When',
    ]);
    const first = within(table).getAllByRole('row')[1];
    await expect(first).toHaveTextContent('Docs Site');
    await expect(
      within(table).getByRole('link', { name: 'Build Add a search box (#12)' }),
    ).toHaveAttribute('href', '/jobs/9');
  },
};

export const StatePills: Story = {
  name: 'State pills: Running sets state in the URL',
  args: { loadJobs: fn(filteringLoader(someJobs)) },
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    await canvas.findByRole('table', { name: 'Jobs' });
    await expect(pill(canvasElement, /^All/)).toHaveTextContent('All8');
    await expect(pill(canvasElement, /^Queued/)).toHaveTextContent('Queued2');
    await expect(pill(canvasElement, /^Running/)).toHaveTextContent('Running3');
    await expect(pill(canvasElement, /^Ended/)).toHaveTextContent('Ended3');
    await expect(args.loadJobs).toHaveBeenLastCalledWith({
      project: 'example-app',
      state: undefined,
    });
    await userEvent.click(pill(canvasElement, /^Running/));
    await expect(address(canvasElement)).toHaveTextContent(
      '/jobs?project=example-app&state=running',
    );
    await waitFor(() =>
      expect(args.loadJobs).toHaveBeenLastCalledWith({
        project: 'example-app',
        state: 'running',
      }),
    );
    await waitFor(() =>
      expect(
        within(canvas.getByRole('table', { name: 'Jobs' })).getAllByRole('row'),
      ).toHaveLength(4),
    );
    await expect(pill(canvasElement, /^All/)).toHaveTextContent('All8');
    await userEvent.click(pill(canvasElement, /^All/));
    await expect(address(canvasElement)).toHaveTextContent(
      /^\/jobs\?project=example-app$/,
    );
  },
};

export const UnknownState: Story = {
  name: 'An unknown state reads as All',
  args: { loadJobs: fn(filteringLoader(someJobs)) },
  parameters: { path: '/jobs?state=Running' },
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    await canvas.findByRole('table', { name: 'Jobs' });
    await expect(pill(canvasElement, /^All/)).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    await expect(args.loadJobs).toHaveBeenLastCalledWith({
      project: undefined,
      state: undefined,
    });
    await expect(address(canvasElement)).toHaveTextContent(
      '/jobs?state=Running',
    );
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

export const TwoHundredJobs: Story = {
  name: 'The 200-job line',
  args: { loadJobs: jobsLoaderOf(countsOf(manyJobs(200))) },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(await canvas.findByText(LIMIT_LINE)).toBeVisible();
    await expect(LIMIT_LINE).toBe('Showing the 200 most recently queued jobs.');
  },
};
