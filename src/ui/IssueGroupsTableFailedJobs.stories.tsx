import type { Meta, StoryObj } from '@storybook/react-vite';
import { MemoryRouter } from 'react-router';
import { expect, within } from 'storybook/test';
import type { FeatureRow } from '../features/types.ts';
import { waitingOnOne, waitingOnThree } from './blocker-fixtures.ts';
import { QUEUED_JOB } from './build-fixtures.ts';
import { assignees } from './components/work-fixtures.ts';
import { APP, asBug, featureList } from './feature-fixtures.ts';
import { writeGroupFolds } from './group-folds.ts';
import { IssueGroupsTable } from './IssueGroupsTable.tsx';
import { ISSUE_GROUP_FOLDS } from './issue-groups-state.ts';

const ENDED_JOBS = `/jobs?${new URLSearchParams({ project: APP, state: 'ended' }).toString()}`;

const failingBug: FeatureRow = {
  ...asBug(waitingOnThree),
  assignees: assignees(1),
  failedJobs: 2,
};

const failingWithJob: FeatureRow = {
  ...waitingOnOne,
  blockedBy: [],
  job: QUEUED_JOB,
  failedJobs: 3,
};

const unknownWithJob: FeatureRow = {
  ...waitingOnOne,
  number: 77,
  reference: '77',
  issue: { status: 'not-found' },
  kind: null,
  outcome: null,
  blockedBy: [],
  failedJobs: 1,
  job: null,
};

const meta = {
  title: 'IssueGroupsTable/FailedJobs',
  component: IssueGroupsTable,
  args: {
    list: featureList([failingBug], null),
    filters: { period: 'all', project: undefined },
    sort: 'last',
    stage: null,
  },
  decorators: [
    (Story) => {
      writeGroupFolds(ISSUE_GROUP_FOLDS, {});
      return (
        <MemoryRouter>
          <div style={{ maxWidth: 480 }}>
            <Story />
          </div>
        </MemoryRouter>
      );
    },
  ],
} satisfies Meta<typeof IssueGroupsTable>;

export default meta;

type Story = StoryObj<typeof meta>;

export const RowWithFailedJobs: Story = {
  name: 'Row with failed jobs',
  play: async ({ canvasElement }) => {
    const header = within(canvasElement).getByRole('rowheader', {
      name: /^Export the board/,
    });
    await expect(header).toHaveAccessibleName(
      'Export the board (#81) Bug Waiting on issue 12 and 2 more Failed jobs, 2 failed jobs of issue #81 Assigned to ada No session yet Example App',
    );
    const badges = [
      ...header.querySelectorAll(
        '.fd-bug-badge, .fd-waiting-badge, .fd-failed-jobs-badge, .fd-assignees',
      ),
    ].map((badge) => badge.className.split(' ')[0]);
    await expect(badges).toEqual([
      'fd-bug-badge',
      'fd-waiting-badge',
      'fd-failed-jobs-badge',
      'fd-assignees',
    ]);
    const badge = header.querySelector('.fd-failed-jobs-badge');
    await expect(badge).toHaveAttribute('data-tone', 'danger');
    await expect(badge?.closest('.fd-issue-link')).toBeNull();
    await expect(
      within(header).getByRole('link', {
        name: 'Failed jobs, 2 failed jobs of issue #81',
      }),
    ).toHaveAttribute('href', ENDED_JOBS);
    await expect(
      badge?.querySelector('[aria-hidden="true"]'),
    ).toHaveTextContent(/^Failed jobs 2$/);
  },
};

export const RowWithAJob: Story = {
  name: 'Row with failed jobs and a queued job',
  args: { list: featureList([failingWithJob], null) },
  play: async ({ canvasElement }) => {
    const header = within(canvasElement).getByRole('rowheader', {
      name: /^Show the cost per role/,
    });
    await expect(header.querySelector('.fd-failed-jobs-badge')).toBeNull();
    await expect(
      within(header).queryByText(/Failed job/),
    ).not.toBeInTheDocument();
  },
};

export const UnknownRow: Story = {
  name: 'Unknown row with a failed job',
  args: { list: featureList([unknownWithJob], null) },
  play: async ({ canvasElement }) => {
    const header = within(canvasElement).getByRole('rowheader', {
      name: /^#77/,
    });
    await expect(
      within(header).getByRole('link', {
        name: 'Failed jobs, 1 failed job of issue #77',
      }),
    ).toHaveAttribute('href', ENDED_JOBS);
    await expect(
      header.querySelector('.fd-failed-jobs-badge [aria-hidden="true"]'),
    ).toHaveTextContent(/^Failed job 1$/);
  },
};
