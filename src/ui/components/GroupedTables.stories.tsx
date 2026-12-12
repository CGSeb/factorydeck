import type { Meta, StoryObj } from '@storybook/react-vite';
import { type ReactElement, useState } from 'react';
import { expect, userEvent, within } from 'storybook/test';
import { GroupMarkerDot, NUMERIC_CELL, RISE_CLASS } from './DataTable.tsx';
import { shownColumns } from './grouped-columns.ts';
import {
  type GroupedLook,
  GroupTable,
  GroupedCard,
  GroupedScroll,
} from './GroupedTables.tsx';
import { groupTableHeadings, groupTableNames } from './grouped-story.ts';
import { heldMotionTimer } from './motion-timer.ts';
import { heldMotionFrame } from './story-motion.ts';
import type { StageGroup } from './StageDot.tsx';

interface Row {
  name: string;
  project: string;
  sessions: number;
  tokens: string;
}

interface Group {
  name: string;
  stage: StageGroup;
  rows: Row[];
}

const GROUPS: Group[] = [
  {
    name: 'In review',
    stage: 'in-review',
    rows: [
      {
        name: 'Weekly digest (#24)',
        project: 'atlas',
        sessions: 7,
        tokens: '340k',
      },
      {
        name: 'Archive projects (#27)',
        project: 'harbor',
        sessions: 3,
        tokens: '130k',
      },
    ],
  },
  {
    name: 'Working',
    stage: 'working',
    rows: [
      {
        name: 'Keyboard shortcuts (#29)',
        project: 'atlas',
        sessions: 4,
        tokens: '96k',
      },
    ],
  },
  {
    name: 'Merged',
    stage: 'merged',
    rows: [
      {
        name: 'Export as CSV (#32)',
        project: 'atlas',
        sessions: 2,
        tokens: '41k',
      },
    ],
  },
];

interface DemoProps {
  look: GroupedLook;
  showProject: boolean;
  folded: readonly string[];
}

function Demo({ look, showProject, folded }: DemoProps): ReactElement {
  const [closed, setClosed] = useState<readonly string[]>(folded);
  const columns = shownColumns([
    { label: 'Issue', width: 60 },
    { label: 'Project', width: 20, shown: showProject },
    { label: 'Sessions', width: 10, numeric: true },
    { label: 'Tokens', width: 10, numeric: true },
  ]);
  return (
    <GroupedCard label="Issues" look={look}>
      <GroupedScroll label="Issues" minWidth="560px">
        {GROUPS.map((group) => (
          <GroupTable
            key={group.name}
            name={group.name}
            count={group.rows.length}
            marker={<GroupMarkerDot marker={{ stage: group.stage }} />}
            note={
              look === 'band'
                ? `${String(group.rows.length)}k tokens`
                : undefined
            }
            columns={columns}
            fold={{
              expanded: !closed.includes(group.name),
              onToggle: () => {
                setClosed(
                  closed.includes(group.name)
                    ? closed.filter((name) => name !== group.name)
                    : [...closed, group.name],
                );
              },
            }}
          >
            {group.rows.map((row) => (
              <tr key={row.name}>
                <th scope="row">{row.name}</th>
                {showProject && <td>{row.project}</td>}
                <td className={NUMERIC_CELL}>{row.sessions}</td>
                <td className={NUMERIC_CELL}>{row.tokens}</td>
              </tr>
            ))}
          </GroupTable>
        ))}
      </GroupedScroll>
    </GroupedCard>
  );
}

const meta = {
  component: Demo,
  args: { look: 'plain', showProject: true, folded: [] },
} satisfies Meta<typeof Demo>;

export default meta;

type Story = StoryObj<typeof meta>;

const ALL_HEADINGS = ['Issue', 'Project', 'Sessions', 'Tokens'];

async function eachOpenGroupHasItsTable(
  canvasElement: HTMLElement,
  open: readonly string[],
  headings: readonly string[],
): Promise<void> {
  const canvas = within(canvasElement);
  await expect(groupTableNames(canvasElement)).toEqual(open);
  for (const name of open) {
    await expect(
      groupTableHeadings(canvas.getByRole('table', { name })),
    ).toEqual(headings);
  }
}

export const SeveralOpenGroups: Story = {
  name: 'Several open groups, one table each',
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole('region', { name: 'Issues' })).toBeVisible();
    await expect(canvas.getAllByRole('heading', { level: 2 })).toHaveLength(3);
    await eachOpenGroupHasItsTable(
      canvasElement,
      ['In review', 'Working', 'Merged'],
      ALL_HEADINGS,
    );
    const scroll = canvasElement.querySelector('.fd-grouped-scroll');
    await expect(scroll?.getAttribute('role')).toBeNull();
    await expect(scroll?.hasAttribute('tabindex')).toBe(false);
    await expect(
      canvasElement.querySelectorAll('[role="region"], section'),
    ).toHaveLength(1);
  },
};

export const SeveralOpenGroupsDark: Story = {
  ...SeveralOpenGroups,
  name: 'Several open groups, dark theme',
  globals: { theme: 'dark' },
};

export const BandHeaders: Story = {
  name: 'Band group headers, edge to edge',
  args: { look: 'band' },
  play: async ({ canvasElement }) => {
    const card = within(canvasElement).getByRole('region', { name: 'Issues' });
    await expect(card).toHaveAttribute('data-look', 'band');
    await eachOpenGroupHasItsTable(
      canvasElement,
      ['In review', 'Working', 'Merged'],
      ALL_HEADINGS,
    );
    await expect(
      within(canvasElement).getByRole('button', { name: 'Working 1' }),
    ).not.toHaveTextContent('tokens');
  },
};

export const BandHeadersDark: Story = {
  ...BandHeaders,
  name: 'Band group headers, dark theme',
  globals: { theme: 'dark' },
};

export const FoldedGroup: Story = {
  name: 'A folded group shows only its heading',
  args: { folded: ['Working'] },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(
      canvas.getByRole('button', { name: 'Working 1' }),
    ).toHaveAttribute('aria-expanded', 'false');
    await expect(canvas.queryByRole('table', { name: 'Working' })).toBeNull();
    await eachOpenGroupHasItsTable(
      canvasElement,
      ['In review', 'Merged'],
      ALL_HEADINGS,
    );
  },
};

const foldMotion = heldMotionTimer();

export const FoldWholeTable: Story = {
  name: 'Folding eases the whole table',
  decorators: [heldMotionFrame(foldMotion)],
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const table = canvas.getByRole('table', { name: 'Working' });
    await userEvent.click(canvas.getByRole('button', { name: 'Working 1' }));
    await expect(table).toHaveAttribute('data-fold', 'closing');
    await expect(table).toHaveAttribute('aria-hidden', 'true');
    await expect(table).toHaveAttribute('inert');
    await expect(table.querySelector('thead')).not.toBeNull();
  },
};

export const HiddenColumn: Story = {
  name: 'Hidden Project column gives its width to the first column',
  args: { showProject: false },
  play: async ({ canvasElement }) => {
    await eachOpenGroupHasItsTable(
      canvasElement,
      ['In review', 'Working', 'Merged'],
      ['Issue', 'Sessions', 'Tokens'],
    );
    for (const table of canvasElement.querySelectorAll('table')) {
      await expect(
        [...table.querySelectorAll('col')].map((col) => col.style.width),
      ).toEqual(['80%', '10%', '10%']);
    }
  },
};

export const At360px: Story = {
  name: 'At 360 px, scrolling sideways in one box',
  decorators: [
    (Story) => (
      <div style={{ width: '360px', maxWidth: '100%' }}>
        <Story />
      </div>
    ),
  ],
  play: async ({ canvasElement }) => {
    const boxes = canvasElement.querySelectorAll('.fd-grouped-scroll');
    await expect(boxes).toHaveLength(1);
    for (const table of canvasElement.querySelectorAll('table')) {
      await expect(boxes[0]).toContainElement(table);
    }
    for (const heading of canvasElement.querySelectorAll('h2')) {
      await expect(boxes[0]).toContainElement(heading);
    }
  },
};

export const At360pxDark: Story = {
  ...At360px,
  name: 'At 360 px, dark theme',
  globals: { theme: 'dark' },
};

const riseMotion = heldMotionTimer();

export const FirstPaint: Story = {
  name: 'First paint raises rows across the group tables',
  decorators: [heldMotionFrame(riseMotion)],
  play: async ({ canvasElement }) => {
    const risen = [...canvasElement.querySelectorAll(`.${RISE_CLASS}`)];
    await expect(risen).toHaveLength(4);
    await expect(new Set(risen.map((row) => row.closest('table'))).size).toBe(
      3,
    );
    await expect(risen.every((row) => row.closest('thead') === null)).toBe(
      true,
    );
    riseMotion.release();
    await expect(canvasElement.querySelector(`.${RISE_CLASS}`)).toBeNull();
  },
};
