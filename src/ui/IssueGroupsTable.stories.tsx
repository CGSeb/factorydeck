import type { Meta, StoryObj } from '@storybook/react-vite';
import { MemoryRouter } from 'react-router';
import { expect, within } from 'storybook/test';
import { GroupedCard } from './components/GroupedTables.tsx';
import { groupTableNames } from './components/grouped-story.ts';
import { boardFeatures } from './feature-board-fixtures.ts';
import { APP, featureList, found } from './feature-fixtures.ts';
import {
  bugWithoutSession,
  closedWithoutCall,
  mergedWithoutCall,
} from './feature-idle-fixtures.ts';
import type { ListGroup } from './features-list.ts';
import { IssueGroupsTable } from './IssueGroupsTable.tsx';
import { type GroupFolds, writeGroupFolds } from './group-folds.ts';
import { ISSUE_GROUP_FOLDS } from './issue-groups-state.ts';
import { ENDED_GROUPS_OPEN as ENDED_OPEN } from './features-story.ts';

const EARLIER_DAY = /^\d{1,2} Jan, \d{2}:\d{2}$/;

function groupHeaders(canvasElement: HTMLElement): HTMLElement[] {
  return [...canvasElement.querySelectorAll<HTMLElement>('.fd-group-toggle')];
}

const meta = {
  component: IssueGroupsTable,
  args: {
    list: featureList(boardFeatures),
    filters: { period: 'all', project: undefined },
    sort: 'last',
    stage: null,
  },
  decorators: [
    (Story, { parameters }) => {
      writeGroupFolds(
        ISSUE_GROUP_FOLDS,
        (parameters as { groupFolds?: GroupFolds<ListGroup> }).groupFolds ?? {},
      );
      return (
        <MemoryRouter>
          <GroupedCard label="Issues" look="band">
            <Story />
          </GroupedCard>
        </MemoryRouter>
      );
    },
  ],
} satisfies Meta<typeof IssueGroupsTable>;

export default meta;

type Story = StoryObj<typeof meta>;

function cellsOf(
  canvasElement: HTMLElement,
  header: string | RegExp,
): string[] {
  const row = within(canvasElement).getByRole('rowheader', {
    name: header,
  }).parentElement;
  if (row === null) throw new Error(`No row ${String(header)}`);
  return within(row)
    .getAllByRole('cell')
    .map((cell) => cell.textContent);
}

const FEATURE_HEADINGS = [
  'Issue',
  'Project',
  'Split by role',
  'Sessions',
  'Rounds',
  'Serenity',
  'Tokens',
  'Last activity',
  'Job',
];

async function expectTableHeadings(canvasElement: HTMLElement): Promise<void> {
  const canvas = within(canvasElement);
  const total = canvas.getByRole('table', { name: 'Total' });
  for (const table of canvas.getAllByRole('table')) {
    await expect(
      within(table)
        .getAllByRole('columnheader')
        .map((cell) => cell.textContent),
    ).toEqual(
      table === total ? ['Issue', 'Sessions', 'Tokens'] : FEATURE_HEADINGS,
    );
  }
}

async function expectSummaryRows(canvasElement: HTMLElement): Promise<void> {
  await expect(cellsOf(canvasElement, 'No work item')).toEqual([
    '',
    '',
    '2',
    '',
    '',
    expect.stringMatching(/^900\.0K/),
    '',
    '',
  ]);
  await expect(cellsOf(canvasElement, 'Total')).toEqual([
    '',
    '',
    '26',
    '',
    '',
    expect.stringMatching(/^27\.6M/),
    '',
    '',
  ]);
}

export const GroupedWithTotal: Story = {
  parameters: { groupFolds: ENDED_OPEN },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole('region', { name: 'Issues' })).toBeVisible();
    await expect(
      canvas.getByRole('link', { name: 'Export button (#52)' }),
    ).toHaveAttribute(
      'href',
      '/features/52?project=%2Fhome%2Fdev%2Fexample-app&period=all',
    );
    await expect(
      canvas.getByRole('group', { name: 'Tokens by role for #61' }),
    ).toHaveTextContent('builder 60%reviewer 25%Orchestration 15%');
    await expect(cellsOf(canvasElement, 'Export button (#52)')).toEqual([
      'Example App',
      'builder 60%reviewer 25%Orchestration 15%',
      '3',
      '1',
      '86',
      expect.stringMatching(/^4\.2MCost ~\$8\.40/),
      expect.stringMatching(EARLIER_DAY),
      '',
    ]);
    await expect(canvas.getByRole('cell', { name: '86' })).toHaveAttribute(
      'data-tone',
      'success',
    );
    await expect(
      canvas.getByRole('cell', { name: '70 below threshold' }),
    ).toHaveAttribute('data-tone', 'warning');
    await expect(cellsOf(canvasElement, 'Retry policy (#60)').slice(3)).toEqual(
      [
        '—',
        '—',
        expect.stringMatching(/^1\.9M/),
        expect.stringMatching(EARLIER_DAY),
        '',
      ],
    );
    await expectSummaryRows(canvasElement);
    await expect(groupTableNames(canvasElement)).toEqual([
      'In review',
      'Working',
      'Backlog',
      'Merged',
      'Closed',
      'Unknown',
      'Total',
    ]);
    await expectTableHeadings(canvasElement);
  },
};

export const OneProject: Story = {
  parameters: { groupFolds: ENDED_OPEN },
  args: {
    list: featureList(boardFeatures.filter((row) => row.project === APP)),
    filters: { period: 'all', project: APP },
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(
      canvas.queryByRole('columnheader', { name: 'Project' }),
    ).toBeNull();
    await expect(cellsOf(canvasElement, 'Export button (#52)')).toEqual([
      'builder 60%reviewer 25%Orchestration 15%',
      '3',
      '1',
      '86',
      expect.stringMatching(/^4\.2M/),
      expect.stringMatching(EARLIER_DAY),
      '',
    ]);
  },
};

export const StageSelected: Story = {
  args: { stage: 'working', sort: 'tokens' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(
      canvas.getAllByRole('rowheader').map((cell) => cell.textContent),
    ).toEqual(['Typed errors (#58)', 'Dark mode (#57)']);
    await expect(canvas.queryByRole('rowheader', { name: 'Total' })).toBeNull();
  },
};

export const ClosedAndUnknown: Story = {
  args: {
    list: featureList(
      boardFeatures.filter((row) => [44, 70, 12].includes(row.number ?? 0)),
      null,
    ),
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(
      groupHeaders(canvasElement).map((cell) => cell.textContent),
    ).toEqual(['Closed1', 'Unknown2']);
    await expect(
      canvas.queryByRole('rowheader', { name: 'No work item' }),
    ).toBeNull();
    await expect(canvas.getByRole('rowheader', { name: '#12' })).toBeVisible();
  },
};

const LONG_TITLE =
  'Explain on the overview why a feature waited for a person before it could be merged';

function issueNumberOf(header: HTMLElement): string | null {
  return header.querySelector('.fd-issue-number')?.textContent ?? null;
}

export const IssueTitleFirst: Story = {
  args: {
    list: featureList(
      [
        ...boardFeatures.filter((row) =>
          [52, 70, 12].includes(row.number ?? 0),
        ),
        ...boardFeatures
          .filter((row) => row.number === 52)
          .map((row) => ({ ...row, ...found(APP, 75, LONG_TITLE) })),
      ],
      null,
    ),
  },
  parameters: { groupFolds: ENDED_OPEN },
  decorators: [
    (Story) => (
      <div style={{ maxWidth: 360 }}>
        <Story />
      </div>
    ),
  ],
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const exportRow = canvas.getByRole('rowheader', {
      name: 'Export button (#52)',
    });
    await expect(exportRow).toHaveTextContent(/^Export button \(#52\)$/);
    await expect(issueNumberOf(exportRow)).toBe('(#52)');
    await expect(
      canvas.getByRole('link', { name: 'Export button (#52)' }),
    ).toHaveAttribute(
      'href',
      '/features/52?project=%2Fhome%2Fdev%2Fexample-app&period=all',
    );
    const longRow = canvas.getByRole('rowheader', {
      name: `${LONG_TITLE} (#75)`,
    });
    await expect(issueNumberOf(longRow)).toBe('(#75)');
    await expect(
      canvas.getByRole('link', { name: `${LONG_TITLE} (#75)` }),
    ).toHaveAttribute(
      'href',
      '/features/75?project=%2Fhome%2Fdev%2Fexample-app&period=all',
    );
    const notFound = canvas.getByRole('rowheader', {
      name: '#70 (not found)',
    });
    await expect(issueNumberOf(notFound)).toBe('#70');
    const notCollected = canvas.getByRole('rowheader', { name: '#12' });
    await expect(issueNumberOf(notCollected)).toBe('#12');
    await expect(
      canvas.getByRole('group', { name: 'Tokens by role for #52' }),
    ).toBeVisible();
  },
};

export const RowsWithoutCall: Story = {
  args: {
    list: featureList(
      [closedWithoutCall, mergedWithoutCall, bugWithoutSession],
      null,
    ),
  },
  parameters: { groupFolds: ENDED_OPEN },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(cellsOf(canvasElement, /^Legacy export/).slice(1, 5)).toEqual([
      '—',
      '0',
      '—',
      '—',
    ]);
    await expect(
      canvas.queryByRole('group', { name: /^Tokens by role/ }),
    ).toBeNull();
    const bug = canvas.getByRole('rowheader', { name: /^Crash on save/ });
    await expect(bug).toHaveTextContent(
      'Crash on save (#71) BugNo session yet',
    );
    await expect(canvas.getAllByText('No session yet')).toHaveLength(1);
  },
};
