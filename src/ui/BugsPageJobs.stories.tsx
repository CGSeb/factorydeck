import type { Meta, StoryObj } from '@storybook/react-vite';
import { MemoryRouter, Route, Routes } from 'react-router';
import { expect, within } from 'storybook/test';
import { BUGS_NOW, bugList, bugRow, bugsLoaderOf } from './bug-fixtures.ts';
import { BugsPage } from './BugsPage.tsx';
import { CANCELLING_JOB, FIXING_JOB, QUEUED_JOB } from './build-fixtures.ts';

const meta = {
  title: 'BugsPage/Jobs',
  component: BugsPage,
  args: { loadBugs: bugsLoaderOf(), now: BUGS_NOW },
  decorators: [
    (Story) => (
      <MemoryRouter initialEntries={['/bugs?period=7d']}>
        <Routes>
          <Route path="/bugs" element={<Story />} />
        </Routes>
      </MemoryRouter>
    ),
  ],
} satisfies Meta<typeof BugsPage>;

export default meta;

type Story = StoryObj<typeof meta>;

function rowOf(canvasElement: HTMLElement, name: string): HTMLElement {
  const header = within(canvasElement).getByRole('rowheader', { name });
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
  name: 'Job links in the Stage cell',
  args: { loadBugs: bugsLoaderOf(jobBugs) },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findByRole('rowheader', {
      name: 'Totals ignore refunds (#81)',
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
        'neutral',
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
        'warning',
      ],
    ] as const) {
      const badge = within(rowOf(canvasElement, name)).getByRole('link', {
        name: link,
      });
      await expect(badge).toHaveAttribute('href', href);
      await expect(badge).toHaveAttribute('data-tone', tone);
      await expect(badge.previousElementSibling).toHaveTextContent(/\S/);
    }
  },
};
