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
import { rowProject, titleText, titled } from './row-title.ts';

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
    name: titled(header),
  }).parentElement;
  if (row === null) throw new Error(`No row ${String(header)}`);
  return within(row)
    .getAllByRole('cell')
    .map((cell) => cell.textContent);
}

const FEATURE_HEADINGS = [
  'Issue',
  'Split by role',
  'Rounds',
  'Serenity',
  'Last activity',
  'Job',
];

async function expectTableHeadings(canvasElement: HTMLElement): Promise<void> {
  const canvas = within(canvasElement);
  const total = canvas.getByRole('table', { name: 'Total' });
  for (const table of canvas.getAllByRole('table')) {
    await expect(
      within(table)
        .queryAllByRole('columnheader')
        .map((cell) => cell.textContent),
    ).toEqual(table === total ? [] : FEATURE_HEADINGS);
  }
}

async function expectSummaryRows(canvasElement: HTMLElement): Promise<void> {
  await expect(cellsOf(canvasElement, 'No work item')).toEqual([
    '2 sessions',
    expect.stringMatching(/^900\.0K.* tokens$/),
  ]);
  await expect(cellsOf(canvasElement, titled('Total'))).toEqual([
    '26 sessions',
    expect.stringMatching(/^27\.6M.* tokens$/),
  ]);
}

async function expectProject(
  canvasElement: HTMLElement,
  title: string,
  project: string,
): Promise<void> {
  const header = within(canvasElement).getByRole('rowheader', {
    name: titled(title),
  });
  await expect(rowProject(header)).toBe(project);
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
    await expectProject(canvasElement, 'Export button (#52)', 'Example App');
    await expect(cellsOf(canvasElement, titled('Export button (#52)'))).toEqual(
      [
        'builder 60%reviewer 25%Orchestration 15%',
        '1',
        '86',
        expect.stringMatching(EARLIER_DAY),
        '',
      ],
    );
    await expect(canvas.getByRole('cell', { name: '86' })).toHaveAttribute(
      'data-tone',
      'success',
    );
    await expect(
      canvas.getByRole('cell', { name: '70 below threshold' }),
    ).toHaveAttribute('data-tone', 'warning');
    await expect(
      cellsOf(canvasElement, titled('Retry policy (#60)')).slice(1),
    ).toEqual(['—', '—', expect.stringMatching(EARLIER_DAY), '']);
    await expectSummaryRows(canvasElement);
    await expect(groupTableNames(canvasElement)).toEqual([
      'In review',
      'Working',
      'Backlog',
      'Merged',
      'Closed',
      'Unknown',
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
    await expect(canvasElement.querySelector('.fd-row-project')).toBeNull();
    await expect(cellsOf(canvasElement, titled('Export button (#52)'))).toEqual(
      [
        'builder 60%reviewer 25%Orchestration 15%',
        '1',
        '86',
        expect.stringMatching(EARLIER_DAY),
        '',
      ],
    );
  },
};

export const StageSelected: Story = {
  args: { stage: 'working', sort: 'tokens' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getAllByRole('rowheader').map(titleText)).toEqual([
      'Typed errors (#58)',
      'Dark mode (#57)',
    ]);
    await expect(
      canvas.queryByRole('rowheader', { name: titled('Total') }),
    ).toBeNull();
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
      canvas.queryByRole('rowheader', { name: titled('No work item') }),
    ).toBeNull();
    await expect(
      canvas.getByRole('rowheader', { name: titled('#12') }),
    ).toBeVisible();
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
      name: titled('Export button (#52)'),
    });
    await expect(titleText(exportRow)).toBe('Export button (#52)');
    await expect(rowProject(exportRow)).toBe('Example App');
    await expect(issueNumberOf(exportRow)).toBe('(#52)');
    await expect(
      canvas.getByRole('link', { name: 'Export button (#52)' }),
    ).toHaveAttribute(
      'href',
      '/features/52?project=%2Fhome%2Fdev%2Fexample-app&period=all',
    );
    const longRow = canvas.getByRole('rowheader', {
      name: titled(`${LONG_TITLE} (#75)`),
    });
    await expect(issueNumberOf(longRow)).toBe('(#75)');
    await expect(
      canvas.getByRole('link', { name: `${LONG_TITLE} (#75)` }),
    ).toHaveAttribute(
      'href',
      '/features/75?project=%2Fhome%2Fdev%2Fexample-app&period=all',
    );
    const notFound = canvas.getByRole('rowheader', {
      name: titled('#70 (not found)'),
    });
    await expect(issueNumberOf(notFound)).toBe('#70');
    const notCollected = canvas.getByRole('rowheader', { name: titled('#12') });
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
    await expect(cellsOf(canvasElement, /^Legacy export/).slice(0, 3)).toEqual([
      '—',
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
