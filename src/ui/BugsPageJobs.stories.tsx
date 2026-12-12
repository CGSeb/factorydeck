import type { Meta, StoryObj } from '@storybook/react-vite';
import { type Mock, expect, fn, userEvent, within } from 'storybook/test';
import type { BuildIssue } from './build-api.ts';
import { BUGS_NOW, bugList, bugRow, bugsLoaderOf } from './bug-fixtures.ts';
import type { LoadBugs } from './bugs-api.ts';
import { BugsPage } from './BugsPage.tsx';
import { bugsAt } from './bugs-story.ts';
import {
  CANCELLING_JOB,
  FIXING_JOB,
  QUEUED_JOB,
  queuedAnswer,
} from './build-fixtures.ts';
import { titled } from './row-title.ts';

const meta = {
  title: 'BugsPage/Jobs',
  component: BugsPage,
  args: { loadBugs: bugsLoaderOf(), now: BUGS_NOW },
  decorators: [bugsAt('/bugs?period=7d')],
} satisfies Meta<typeof BugsPage>;

export default meta;

type Story = StoryObj<typeof meta>;

function rowOf(canvasElement: HTMLElement, name: string): HTMLElement {
  const header = within(canvasElement).getByRole('rowheader', {
    name: titled(name),
  });
  const row = header.closest('tr');
  if (row === null) throw new Error(`No row for ${name}`);
  return row;
}

const jobBugs = bugList({
  open: [
    bugRow(81, 'Totals ignore refunds', { stage: 'ready' }),
    bugRow(82, 'Dates shift by a day', { stage: 'ready', job: QUEUED_JOB }),
  ],
  fixing: [
    bugRow(83, 'Export stalls on large files', {
      stage: 'working',
      job: { ...FIXING_JOB, id: 83 },
    }),
    bugRow(84, 'Login loops after a reset', {
      stage: 'in-review',
      job: { ...CANCELLING_JOB, id: 84 },
    }),
  ],
});

export const JobLinks: Story = {
  name: 'Job links in the Job column',
  args: { loadBugs: bugsLoaderOf(jobBugs) },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findByRole('rowheader', {
      name: titled('Totals ignore refunds (#81)'),
    });
    const ready = rowOf(canvasElement, 'Totals ignore refunds (#81)');
    await expect(within(ready).queryByRole('button')).toBeNull();
    await expect(
      within(ready).queryByRole('link', { name: /job of issue/ }),
    ).toBeNull();
    for (const [name, link, href, tone] of [
      [
        'Dates shift by a day (#82)',
        'Queued job of issue #82',
        '/jobs/31',
        'warning',
      ],
      [
        'Export stalls on large files (#83)',
        'Fixing job of issue #83',
        '/jobs/83',
        'info',
      ],
      [
        'Login loops after a reset (#84)',
        'Cancelling… job of issue #84',
        '/jobs/84',
        'danger',
      ],
    ] as const) {
      const badge = within(rowOf(canvasElement, name)).getByRole('link', {
        name: link,
      });
      await expect(badge).toHaveAttribute('href', href);
      await expect(badge).toHaveAttribute('data-tone', tone);
      await expect(badge.closest('td')).toHaveClass('fd-build-cell');
    }
  },
};

function queueing(): { loadBugs: LoadBugs; buildIssue: Mock<BuildIssue> } {
  const queued = new Set<string>();
  return {
    loadBugs: (filters) =>
      bugsLoaderOf(
        bugList({
          ...jobBugs.groups,
          open: jobBugs.groups.open.map((row) => {
            const answer = queuedAnswer(row);
            return queued.has(row.reference) && answer.status === 'queued'
              ? { ...row, job: answer.job }
              : row;
          }),
        }),
      )(filters),
    buildIssue: fn<BuildIssue>((key) => {
      queued.add(key.reference);
      return Promise.resolve(queuedAnswer(key));
    }),
  };
}

export const FixOnReadyBug: Story = {
  name: 'Fix on a Ready bug',
  args: queueing(),
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    await canvas.findAllByRole('columnheader', { name: 'Job' });
    const ready = rowOf(canvasElement, 'Totals ignore refunds (#81)');
    await userEvent.click(
      within(ready).getByRole('button', { name: 'Fix bug #81' }),
    );
    await expect(args.buildIssue).toHaveBeenCalledWith({
      project: jobBugs.groups.open[0]?.project,
      reference: '81',
    });
    await expect(
      await within(ready).findByRole('link', {
        name: 'Queued job of issue #81',
      }),
    ).toHaveAttribute('href', '/jobs/181');
    await expect(
      within(
        rowOf(canvasElement, 'Export stalls on large files (#83)'),
      ).queryByRole('button'),
    ).toBeNull();
  },
};
