import type { Meta, StoryObj } from '@storybook/react-vite';
import { MemoryRouter } from 'react-router';
import { expect, within } from 'storybook/test';
import type { FeatureRow } from '../features/types.ts';
import { boardFeatures } from './feature-board-fixtures.ts';
import { APP, featureList, found, withoutCall } from './feature-fixtures.ts';
import type { ListGroup } from './features-list.ts';
import { ENDED_GROUPS_OPEN } from './features-story.ts';
import { type GroupFolds, writeGroupFolds } from './group-folds.ts';
import { ISSUE_GROUP_FOLDS } from './issue-groups-state.ts';
import { IssueGroupsTable } from './IssueGroupsTable.tsx';

const NOW = new Date(2026, 10, 24, 14, 5, 0);

function local(day: number, hour: number, minute: number, second = 0): string {
  return new Date(2026, 10, day, hour, minute, second).toISOString();
}

function boardRow(number: number): FeatureRow {
  const row = boardFeatures.find((candidate) => candidate.number === number);
  if (row === undefined) throw new Error(`No board row #${String(number)}`);
  return row;
}

function workedAt(number: number, lastAt: string): FeatureRow {
  const row = boardRow(number);
  return { ...row, allTime: { ...row.allTime, lastAt } };
}

function lastActivityCell(
  canvasElement: HTMLElement,
  header: RegExp,
): HTMLElement {
  const row = within(canvasElement).getByRole('rowheader', {
    name: header,
  }).parentElement;
  if (row === null) throw new Error(`No row ${header.source}`);
  const cell = within(row).getAllByRole('cell').at(-2);
  if (cell === undefined) throw new Error(`No cell in ${header.source}`);
  return cell;
}

async function expectTime(
  cell: HTMLElement,
  at: string,
  text: string,
  title: string,
): Promise<void> {
  const time = cell.querySelector('time');
  await expect(time).not.toBeNull();
  await expect(time).toHaveAttribute('datetime', at);
  await expect(time).toHaveAttribute('title', title);
  await expect(cell).toHaveTextContent(new RegExp(`^${text}$`));
}

const meta = {
  title: 'IssueGroupsTable/LastActivity',
  component: IssueGroupsTable,
  args: {
    list: featureList([workedAt(61, local(24, 14, 4, 30))], null),
    filters: { period: 'all', project: undefined },
    sort: 'last',
    stage: null,
    now: NOW,
  },
  decorators: [
    (Story, { parameters }) => {
      writeGroupFolds(
        ISSUE_GROUP_FOLDS,
        (parameters as { groupFolds?: GroupFolds<ListGroup> }).groupFolds ?? {},
      );
      return (
        <MemoryRouter>
          <Story />
        </MemoryRouter>
      );
    },
  ],
} satisfies Meta<typeof IssueGroupsTable>;

export default meta;

type Story = StoryObj<typeof meta>;

export const WorkedJustNow: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const headers = within(canvas.getAllByRole('table')[0] ?? canvasElement)
      .getAllByRole('columnheader')
      .filter((cell) => cell.getAttribute('scope') === 'col');
    await expect(headers.at(-1)).toHaveTextContent('Job');
    await expect(headers.at(-2)).toHaveTextContent('Last activity');
    await expect(headers.at(-3)).toHaveTextContent('Tokens');
    await expect(
      within(headers.at(-2) ?? canvasElement).queryByRole('button'),
    ).toBeNull();
    await expectTime(
      lastActivityCell(canvasElement, /^Bulk import/),
      local(24, 14, 4, 30),
      'just now',
      '24 Nov 2026, 14:04',
    );
  },
};

export const WorkedAMinuteAgo: Story = {
  args: {
    list: featureList([workedAt(61, local(24, 14, 4))], null),
    filters: { period: 'all', project: APP },
  },
  play: async ({ canvasElement }) => {
    await expectTime(
      lastActivityCell(canvasElement, /^Bulk import/),
      local(24, 14, 4),
      '1 min ago',
      '24 Nov 2026, 14:04',
    );
  },
};

export const WorkedToday: Story = {
  args: {
    list: featureList([workedAt(57, local(24, 9, 12))], null),
  },
  play: async ({ canvasElement }) => {
    await expectTime(
      lastActivityCell(canvasElement, /^Dark mode/),
      local(24, 9, 12),
      'Today, 09:12',
      '24 Nov 2026, 09:12',
    );
  },
};

export const WorkedOnAnEarlierDay: Story = {
  args: {
    list: featureList([workedAt(52, local(22, 17, 33))], null),
  },
  parameters: { groupFolds: ENDED_GROUPS_OPEN },
  play: async ({ canvasElement }) => {
    await expectTime(
      lastActivityCell(canvasElement, /^Export button/),
      local(22, 17, 33),
      '22 Nov, 17:33',
      '22 Nov 2026, 17:33',
    );
  },
};

export const NoSessionInEveryGroup: Story = {
  args: {
    list: featureList([
      withoutCall(found(APP, 72, 'Search box'), 'ready'),
      withoutCall(found(APP, 75, 'Old importer'), 'merged'),
      workedAt(61, local(24, 9, 12)),
    ]),
  },
  parameters: { groupFolds: ENDED_GROUPS_OPEN },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    for (const header of [/^Search box/, /^Old importer/]) {
      const cell = lastActivityCell(canvasElement, header);
      await expect(cell).toHaveTextContent(/^—$/);
      await expect(cell.querySelector('time')).toBeNull();
    }
    for (const header of [/^No work item/, /^Total/]) {
      await expect(lastActivityCell(canvasElement, header)).toHaveTextContent(
        /^$/,
      );
    }
    await expect(canvas.getAllByText('No session yet')).toHaveLength(2);
  },
};
