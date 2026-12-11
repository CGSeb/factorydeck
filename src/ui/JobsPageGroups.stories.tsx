import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, userEvent, waitFor, within } from 'storybook/test';
import type { JobsQuery } from './jobs-api.ts';
import {
  JOBS_NOW,
  countsOf,
  failedJob,
  filteringLoader,
  finishedJob,
  jobsLoaderOf,
  manyJobs,
  someJobs,
} from './jobs-fixtures.ts';
import {
  address,
  atJobsPath,
  groupButton,
  groupHeading,
  groupHeaders,
  jobRows,
  jobStates,
  pill,
  pillTexts,
  storedJobGroups,
  strip,
} from './jobs-page-story.ts';
import { JobsPage } from './JobsPage.tsx';
import { LIMIT_LINE, jobGroupOf } from './jobs-view.ts';
import { heldAfterFirst, storyGate } from './story-gate.ts';

const meta = {
  title: 'JobsPage/Groups',
  component: JobsPage,
  args: {
    loadJobs: filteringLoader(someJobs),
    now: JOBS_NOW,
  },
  decorators: [atJobsPath],
} satisfies Meta<typeof JobsPage>;

export default meta;

type Story = StoryObj<typeof meta>;

export const ThreeGroupsEndedFolded: Story = {
  name: 'All three groups, Ended folded',
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findByRole('table', { name: 'Queued jobs' });
    const table = canvasElement;
    await expect(groupHeaders(table)).toEqual([
      'Running3',
      'Queued2',
      'Ended3',
    ]);
    await expect(groupButton(table, /^Running/)).toHaveAttribute(
      'aria-expanded',
      'true',
    );
    await expect(groupButton(table, /^Queued/)).toHaveAttribute(
      'aria-expanded',
      'true',
    );
    await expect(groupButton(table, /^Ended/)).toHaveAttribute(
      'aria-expanded',
      'false',
    );
    await expect(jobStates(canvasElement)).toEqual([
      'Running',
      'Cancelling…',
      'Running',
      'Queued',
      'Queued',
    ]);
    await expect(
      within(groupHeading(canvasElement, /^Ended/)).getByText(
        '1 finished · 1 failed · 1 cancelled',
      ),
    ).toBeVisible();
    await expect(
      canvas.queryByRole('table', { name: 'Ended jobs' }),
    ).toBeNull();
    await expect(pillTexts(canvasElement)).toEqual([
      'Queued2',
      'Running3',
      'Ended3',
    ]);
    await expect(canvas.queryByText(LIMIT_LINE)).toBeNull();
    await expect(storedJobGroups()).toBeNull();
  },
};

export const EndedOpened: Story = {
  name: 'Ended opened and remembered',
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findByRole('table', { name: 'Queued jobs' });
    const table = canvasElement;
    await userEvent.click(groupButton(table, /^Ended/));
    await expect(groupButton(table, /^Ended/)).toHaveAttribute(
      'aria-expanded',
      'true',
    );
    await expect(
      jobRows(await canvas.findByRole('table', { name: 'Ended jobs' })).map(
        (row) => row.querySelector('[data-tone]')?.textContent,
      ),
    ).toEqual(['Finished', 'Cancelled', 'Failed']);
    await expect(storedJobGroups()).toBe('{"ended":"open"}');
    await userEvent.click(groupButton(table, /^Running/));
    await expect(canvas.queryAllByRole('article')).toHaveLength(0);
    await expect(storedJobGroups()).toBe('{"running":"folded","ended":"open"}');
  },
};

export const RememberedFolds: Story = {
  name: 'Remembered choices apply at load',
  parameters: { groupFolds: { running: 'folded', ended: 'open' } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findByRole('table', { name: 'Ended jobs' });
    const table = canvasElement;
    await expect(groupButton(table, /^Running/)).toHaveAttribute(
      'aria-expanded',
      'false',
    );
    await expect(groupButton(table, /^Ended/)).toHaveAttribute(
      'aria-expanded',
      'true',
    );
    await expect(jobStates(canvasElement)).toHaveLength(5);
  },
};

export const EndedOnly: Story = {
  name: 'Only ended jobs: Ended still folded',
  args: { loadJobs: filteringLoader([finishedJob, failedJob]) },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findByRole('heading', { level: 2, name: /^Ended/ });
    await expect(groupHeaders(canvasElement)).toEqual(['Ended2']);
    await expect(groupButton(canvasElement, /^Ended/)).toHaveAttribute(
      'aria-expanded',
      'false',
    );
    await expect(canvas.queryByRole('table')).toBeNull();
  },
};

export const SelectedState: Story = {
  name: 'A selected state: only its group, open',
  args: { loadJobs: fn(filteringLoader(someJobs)) },
  parameters: { path: '/jobs?project=example-app&state=ended' },
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    const table = await canvas.findByRole('table', { name: 'Ended jobs' });
    await expect(args.loadJobs).toHaveBeenLastCalledWith({
      project: 'example-app',
      state: 'ended',
    });
    await expect(pill(canvasElement, /^Ended/)).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    await expect(groupHeaders(canvasElement)).toEqual(['Ended3']);
    await expect(
      canvasElement.querySelector('.fd-jobs-group-heading button'),
    ).toBeNull();
    await expect(jobRows(table)).toHaveLength(3);
  },
};

export const SelectingAState: Story = {
  name: 'Selecting Running sets state, selecting it again removes it',
  args: { loadJobs: fn(filteringLoader(someJobs)) },
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    await canvas.findByRole('table', { name: 'Queued jobs' });
    await expect(args.loadJobs).toHaveBeenLastCalledWith({
      project: 'example-app',
      state: undefined,
    });
    await userEvent.click(pill(canvasElement, /^Running/));
    await expect(address(canvasElement)).toHaveTextContent(
      '/jobs?project=example-app&state=running',
    );
    await waitFor(() =>
      expect(groupHeaders(canvasElement)).toEqual(['Running3']),
    );
    await expect(pill(canvasElement, /^Ended/)).toHaveTextContent('Ended3');
    await userEvent.click(pill(canvasElement, /^Running/));
    await expect(address(canvasElement)).toHaveTextContent(
      /^\/jobs\?project=example-app$/,
    );
    await waitFor(() =>
      expect(groupHeaders(canvasElement)).toEqual([
        'Running3',
        'Queued2',
        'Ended3',
      ]),
    );
  },
};

export const UnknownState: Story = {
  name: 'An unknown state selects none',
  args: { loadJobs: fn(filteringLoader(someJobs)) },
  parameters: { path: '/jobs?state=Running' },
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    await canvas.findByRole('table', { name: 'Queued jobs' });
    await expect(
      within(strip(canvasElement)).queryByRole('button', { pressed: true }),
    ).toBeNull();
    await expect(args.loadJobs).toHaveBeenLastCalledWith({
      project: undefined,
      state: undefined,
    });
    await expect(address(canvasElement)).toHaveTextContent(
      '/jobs?state=Running',
    );
  },
};

const reloaded = storyGate();

export const KeepsRowsWhileReloading: Story = {
  name: 'A state change keeps the groups until the answer arrives',
  args: {
    loadJobs: heldAfterFirst(reloaded, (_call: number, query: JobsQuery) => ({
      ...countsOf(someJobs),
      jobs: someJobs.filter(
        (item) => query.state === undefined || jobGroupOf(item) === query.state,
      ),
    })),
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findByRole('table', { name: 'Queued jobs' });
    const table = canvasElement;
    await userEvent.click(pill(canvasElement, /^Queued/));
    await expect(pill(canvasElement, /^Queued/)).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    await expect(groupHeaders(table)).toEqual([
      'Running3',
      'Queued2',
      'Ended3',
    ]);
    await expect(pillTexts(canvasElement)).toEqual([
      'Queued2',
      'Running3',
      'Ended3',
    ]);
    reloaded.open();
    await waitFor(() =>
      expect(groupHeaders(canvasElement)).toEqual(['Queued2']),
    );
  },
};

export const TwoHundredJobs: Story = {
  name: 'The 200-job line, once Ended is open',
  args: {
    loadJobs: jobsLoaderOf({
      ...countsOf(manyJobs(200)),
      counts: {
        all: 230,
        queued: 0,
        running: 0,
        ended: 230,
        succeeded: 230,
        failed: 0,
        cancelled: 0,
      },
    }),
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findByRole('heading', { level: 2, name: /^Ended/ });
    const table = canvasElement;
    await expect(groupHeaders(table)).toEqual(['Ended230']);
    await expect(canvas.queryByText(LIMIT_LINE)).toBeNull();
    await userEvent.click(groupButton(table, /^Ended/));
    await expect(await canvas.findByText(LIMIT_LINE)).toBeVisible();
    await expect(LIMIT_LINE).toBe('Showing the 200 most recently ended jobs.');
    await expect(pill(canvasElement, /^Ended/)).toHaveTextContent('Ended230');
  },
};
