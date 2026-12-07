import type { Meta, StoryObj } from '@storybook/react-vite';
import { MemoryRouter } from 'react-router';
import { expect, fn, within } from 'storybook/test';
import type { FeatureRow } from '../features/types.ts';
import { openBlocker } from './blocker-fixtures.ts';
import type { BuildIssue } from './build-api.ts';
import {
  RUNNING_JOB,
  boardRow,
  queuedAnswer,
  readyRow,
} from './build-fixtures.ts';
import { assignees } from './components/work-fixtures.ts';
import { APP, asBug, featureList, outcome } from './feature-fixtures.ts';
import { OverviewBoard } from './OverviewBoard.tsx';

const ENDED_JOBS = `/jobs?${new URLSearchParams({ project: APP, state: 'ended' }).toString()}`;

const failingReady: FeatureRow = {
  ...readyRow,
  assignees: assignees(2),
  failedJobs: 2,
};

const failingBugInReview: FeatureRow = asBug(
  boardRow(70, 'Totals round twice', 'in-review', {
    outcome: outcome('in-review', 86, 2),
    blockedBy: [openBlocker(12)],
    failedJobs: 1,
  }),
);

const failingWithJob: FeatureRow = boardRow(65, 'Pick a runner', 'working', {
  job: RUNNING_JOB,
  failedJobs: 3,
});

const manyFailures: FeatureRow = boardRow(71, 'Sort the jobs', 'needs-spec', {
  failedJobs: 140,
});

const meta = {
  title: 'OverviewBoard/FailedJobs',
  component: OverviewBoard,
  decorators: [
    (Story) => (
      <MemoryRouter>
        <Story />
      </MemoryRouter>
    ),
  ],
  args: {
    features: featureList(
      [failingReady, failingBugInReview, failingWithJob, manyFailures],
      null,
    ),
    filters: { period: '7d', project: undefined },
    kind: null,
    onKindChange: fn(),
    buildIssue: fn<BuildIssue>((key) => Promise.resolve(queuedAnswer(key))),
    onBuilt: fn(),
    now: new Date('2026-01-07T09:13:00.000Z'),
  },
} satisfies Meta<typeof OverviewBoard>;

export default meta;

type Story = StoryObj<typeof meta>;

function cardOf(canvasElement: HTMLElement, number: number): HTMLElement {
  const title = within(canvasElement).getByText(`#${String(number)}`);
  const card = title.closest('article');
  if (card === null) throw new Error(`No card for #${String(number)}`);
  return card;
}

function groupOf(card: HTMLElement): string[] {
  const group = card.querySelector('.fd-issue-card-badges');
  return [...(group?.children ?? [])].map(
    (child) =>
      child.querySelector('[aria-hidden="true"]')?.textContent ??
      child.textContent,
  );
}

export const CardWithFailedJobs: Story = {
  name: 'Ready card with failed jobs',
  play: async ({ canvasElement }) => {
    const card = cardOf(canvasElement, 60);
    await expect(groupOf(card)).toEqual([
      'Failed jobs 2',
      'Build',
      '@ada @bob-the-very-long-login-of-a-builder',
    ]);
    const link = within(card).getByRole('link', {
      name: 'Failed jobs, 2 failed jobs of issue #60',
    });
    await expect(link).toHaveAttribute('href', ENDED_JOBS);
    await expect(link.closest('.fd-issue-card-title')).toBeNull();
    await expect(card.querySelector('.fd-failed-jobs-badge')).toHaveAttribute(
      'data-tone',
      'danger',
    );
  },
};

export const BugWithEveryBadge: Story = {
  name: 'Bug in review with every badge',
  play: async ({ canvasElement }) => {
    const card = cardOf(canvasElement, 70);
    await expect(groupOf(card)).toEqual([
      'Bug',
      'serenity 86',
      'round 2',
      'Waiting on #12',
      'Failed job 1',
    ]);
    await expect(
      within(card).getByRole('link', {
        name: 'Failed jobs, 1 failed job of issue #70',
      }),
    ).toBeInTheDocument();
  },
};

export const CardWithAJob: Story = {
  name: 'Card with failed jobs and a running job',
  play: async ({ canvasElement }) => {
    const card = cardOf(canvasElement, 65);
    await expect(card.querySelector('.fd-failed-jobs-badge')).toBeNull();
    await expect(
      within(card).queryByText(/Failed job/),
    ).not.toBeInTheDocument();
  },
};

export const CardAboveNinetyNine: Story = {
  name: 'Card with more than 99 failed jobs',
  play: async ({ canvasElement }) => {
    const card = cardOf(canvasElement, 71);
    await expect(groupOf(card)).toContain('Failed jobs 99+');
    await expect(
      within(card).getByRole('link', {
        name: 'Failed jobs, 140 failed jobs of issue #71',
      }),
    ).toBeInTheDocument();
  },
};
