import type { Meta, StoryObj } from '@storybook/react-vite';
import { MemoryRouter } from 'react-router';
import { expect, fn, within } from 'storybook/test';
import { QUEUED_JOB } from './build-fixtures.ts';
import { BUGS_NOW, bugList, bugRow, inVersion } from './bug-fixtures.ts';
import { APP } from './feature-fixtures.ts';
import { FIRST_SHOWN_ROWS } from './bugs-view.ts';
import { BugsTable } from './BugsTable.tsx';
import { titled } from './row-title.ts';

const ENDED_JOBS = `/jobs?${new URLSearchParams({ project: APP, state: 'ended' }).toString()}`;

const list = bugList({
  open: [bugRow(72, 'Export drops the last row', { failedJobs: 1 })],
  fixing: [
    bugRow(74, 'Chart legend overlaps', {
      stage: 'working',
      job: QUEUED_JOB,
      failedJobs: 4,
    }),
  ],
  fixed: [
    inVersion(
      bugRow(76, 'Session expires early', {
        stage: 'merged',
        failedJobs: 120,
      }),
      2,
      5,
    ),
  ],
});

const meta = {
  title: 'BugsTable/FailedJobs',
  component: BugsTable,
  args: {
    list,
    groups: ['open', 'fixing', 'fixed'],
    view: {
      filters: { period: '7d', project: undefined },
      stage: null,
      now: BUGS_NOW,
      shown: FIRST_SHOWN_ROWS,
      onMore: fn(),
      foldOf: () => ({ expanded: true, onToggle: fn() }),
    },
  },
  decorators: [
    (Story) => (
      <MemoryRouter>
        <Story />
      </MemoryRouter>
    ),
  ],
} satisfies Meta<typeof BugsTable>;

export default meta;

type Story = StoryObj<typeof meta>;

function headerOf(canvasElement: HTMLElement, title: RegExp): HTMLElement {
  return within(canvasElement).getByRole('rowheader', { name: titled(title) });
}

export const RowsWithFailedJobs: Story = {
  name: 'Bugs with failed jobs',
  play: async ({ canvasElement }) => {
    const open = headerOf(canvasElement, /^Export drops the last row/);
    await expect(open).toHaveAccessibleName(
      'Export drops the last row (#72) Failed jobs, 1 failed job of issue #72 Example App',
    );
    const badge = open.querySelector('.fd-failed-jobs-badge');
    await expect(badge?.previousElementSibling).toHaveClass('fd-issue-link');
    await expect(badge?.closest('.fd-issue-link')).toBeNull();
    await expect(badge).toHaveAttribute('data-tone', 'danger');
    await expect(
      within(open).getByRole('link', {
        name: 'Failed jobs, 1 failed job of issue #72',
      }),
    ).toHaveAttribute('href', ENDED_JOBS);
    const fixed = headerOf(canvasElement, /^Session expires early/);
    await expect(fixed).toHaveAccessibleName(
      'Session expires early (#76) Version 2 Failed jobs, 120 failed jobs of issue #76 Example App',
    );
    await expect(
      fixed.querySelector('.fd-failed-jobs-badge [aria-hidden="true"]'),
    ).toHaveTextContent(/^Failed jobs 99\+$/);
  },
};

export const RowWithAJob: Story = {
  name: 'Bug with failed jobs and a queued job',
  play: async ({ canvasElement }) => {
    const header = headerOf(canvasElement, /^Chart legend overlaps/);
    await expect(header.querySelector('.fd-failed-jobs-badge')).toBeNull();
    await expect(
      within(header).queryByText(/Failed job/),
    ).not.toBeInTheDocument();
  },
};
