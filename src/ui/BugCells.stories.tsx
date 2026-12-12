import type { Meta, StoryObj } from '@storybook/react-vite';
import type { ReactElement } from 'react';
import { MemoryRouter } from 'react-router';
import { expect, within } from 'storybook/test';
import type { BugGroup, BugRow } from '../bugs/types.ts';
import { BUGS_NOW, bugRow } from './bug-fixtures.ts';
import { BugAgeCell, BugTitleCell } from './BugCells.tsx';
import { ageShares } from './bugs-view.ts';
import { DataTable } from './components/DataTable.tsx';
import { titled } from './row-title.ts';

const HOUR = 3_600_000;

function hoursAgo(hours: number): string {
  return new Date(BUGS_NOW.getTime() - hours * HOUR).toISOString();
}

function AgeRows({
  rows,
  group,
}: {
  rows: readonly BugRow[];
  group: BugGroup;
}): ReactElement {
  const share = ageShares(rows, group, BUGS_NOW);
  return (
    <MemoryRouter>
      <DataTable label="Bugs">
        <table>
          <thead>
            <tr>
              <th scope="col">Bug</th>
              <th scope="col">Age</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.reference}>
                <BugTitleCell
                  row={row}
                  filters={{ period: '7d', project: undefined }}
                />
                <BugAgeCell
                  row={row}
                  group={group}
                  now={BUGS_NOW}
                  share={share(row)}
                />
              </tr>
            ))}
          </tbody>
        </table>
      </DataTable>
    </MemoryRouter>
  );
}

const meta = {
  title: 'BugsPage/Age bars',
  component: AgeRows,
  args: {
    group: 'open',
    rows: [
      bugRow(81, 'Export drops the last row', { createdAt: hoursAgo(80) }),
      bugRow(82, 'Wrong total on the invoice', { createdAt: hoursAgo(40) }),
      bugRow(83, 'Login loops on refresh', { createdAt: hoursAgo(20) }),
    ],
  },
} satisfies Meta<typeof AgeRows>;

export default meta;

type Story = StoryObj<typeof meta>;

function barWidths(canvasElement: HTMLElement): string[] {
  return [
    ...canvasElement.querySelectorAll<HTMLElement>('.fd-bugs-age-bar'),
  ].map((bar) => bar.querySelector<HTMLElement>('span')?.style.width ?? 'none');
}

export const SeveralRows: Story = {
  name: 'Several rows, scaled to the longest',
  play: async ({ canvasElement }) => {
    await expect(barWidths(canvasElement)).toEqual(['100%', '50%', '25%']);
    for (const bar of canvasElement.querySelectorAll('.fd-bugs-age-bar')) {
      await expect(bar).toHaveAttribute('aria-hidden', 'true');
      await expect(bar).toHaveAttribute('data-group', 'open');
    }
    const row = within(canvasElement)
      .getByRole('rowheader', {
        name: titled('Wrong total on the invoice (#82)'),
      })
      .closest('tr');
    if (row === null) throw new Error('No row');
    await expect(within(row).getByRole('cell')).toHaveTextContent(
      /^Open for 1 d 16 h$/,
    );
  },
};

export const OneRow: Story = {
  name: 'One row, full width',
  args: {
    group: 'fixing',
    rows: [bugRow(84, 'Search ignores accents', { createdAt: hoursAgo(3) })],
  },
  play: async ({ canvasElement }) => {
    await expect(barWidths(canvasElement)).toEqual(['100%']);
  },
};

export const FixedRows: Story = {
  name: 'Fixed, to the merge or the close',
  args: {
    group: 'fixed',
    rows: [
      bugRow(85, 'Empty state shows twice', {
        stage: 'merged',
        createdAt: hoursAgo(60),
        mergedAt: hoursAgo(12),
      }),
      bugRow(86, 'Crash on an empty file', {
        stage: 'closed',
        createdAt: hoursAgo(30),
        closedAt: hoursAgo(6),
      }),
    ],
  },
  play: async ({ canvasElement }) => {
    await expect(barWidths(canvasElement)).toEqual(['100%', '50%']);
    await expect(
      within(canvasElement).getByRole('cell', { name: 'Closed after 1 d 0 h' }),
    ).toBeVisible();
  },
};
