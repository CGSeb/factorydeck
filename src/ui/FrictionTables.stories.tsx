import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, within } from 'storybook/test';
import { surfaceFrame } from './components/story-frame.ts';
import { LONG_HOOK, frictionStats, statsFor } from './frictions-fixtures.ts';
import { occurrencesLoaderOf, outputLoaderOf } from './occurrence-fixtures.ts';
import { columnTexts, tableHeadings, tablesRouter } from './frictions-story.ts';
import { FrictionTables } from './FrictionTables.tsx';

const meta = {
  title: 'Frictions/FrictionTables',
  component: FrictionTables,
  decorators: [surfaceFrame, tablesRouter],
  args: {
    stats: frictionStats,
    kind: undefined,
    scope: { project: undefined, period: '30d' },
    filters: { period: '30d', project: undefined, kind: undefined },
    loadOccurrences: occurrencesLoaderOf(),
    loadOutput: outputLoaderOf(),
  },
} satisfies Meta<typeof FrictionTables>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Every: Story = {
  name: 'Every kind',
  play: async ({ canvasElement }) => {
    await expect(tableHeadings(canvasElement)).toEqual([
      'By category',
      'By tool',
      'Failed commands',
      'Repeated failures',
      'Stop blocked',
    ]);
  },
};

export const StopBlocked: Story = {
  name: 'Stop blocked only',
  args: { stats: statsFor('stop-blocked'), kind: 'stop-blocked' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(tableHeadings(canvasElement)).toEqual(['Stop blocked']);
    const table = canvas.getByRole('table', { name: 'Stop blocked' });
    await expect(
      within(table).getByRole('rowheader', { name: LONG_HOOK }),
    ).toBeVisible();
    await expect(columnTexts(table, 1)).toEqual(['4', '1']);
  },
};

export const EmptyHook: Story = {
  name: 'A hook without its command',
  args: {
    stats: statsFor('stop-blocked', {
      ...frictionStats,
      hooks: [
        { command: '', blocks: 1, sessions: 1, lastAt: '2026-11-20T11:00:00Z' },
      ],
    }),
    kind: 'stop-blocked',
  },
  play: async ({ canvasElement }) => {
    const table = within(canvasElement).getByRole('table', {
      name: 'Stop blocked',
    });
    await expect(columnTexts(table, 0)).toEqual(['—']);
  },
};

export const ToolErrorsWithoutRows: Story = {
  name: 'Tool errors left out when empty',
  args: {
    stats: {
      ...frictionStats,
      categories: [],
      tools: [],
      commands: [],
      repeated: [],
    },
  },
  play: async ({ canvasElement }) => {
    await expect(tableHeadings(canvasElement)).toEqual([
      'Repeated failures',
      'Stop blocked',
    ]);
  },
};

function pairOf(canvasElement: HTMLElement): HTMLElement | null {
  return canvasElement.querySelector<HTMLElement>('.fd-friction-pair');
}

export const BothCommandTables: Story = {
  name: 'Failed commands and Repeated failures side by side',
  play: async ({ canvasElement }) => {
    const pair = pairOf(canvasElement);
    await expect(pair).toHaveAttribute('data-count', '2');
    await expect(
      within(pair ?? canvasElement)
        .getAllByRole('heading', { level: 2 })
        .map((heading) => heading.textContent),
    ).toEqual(['Failed commands', 'Repeated failures']);
    const repeated = within(canvasElement).getByRole('table', {
      name: 'Repeated failures',
    });
    await expect(repeated.querySelectorAll('thead th')).toHaveLength(6);
    await expect(
      within(repeated).getByRole('link', { name: 'Build the frictions page' }),
    ).toHaveAttribute('title', 'Build the frictions page');
    await expect(
      within(repeated).getByText('pnpm', { selector: '.fd-friction-cut' }),
    ).toHaveAttribute('title', 'pnpm');
  },
};

export const OneCommandTable: Story = {
  name: 'Only Repeated failures, full width',
  args: { stats: { ...frictionStats, commands: [] } },
  play: async ({ canvasElement }) => {
    const pair = pairOf(canvasElement);
    await expect(pair).toHaveAttribute('data-count', '1');
    await expect(pair?.children).toHaveLength(1);
  },
};

export const At360: Story = {
  name: 'At 360 px',
  decorators: [
    (Story) => (
      <div style={{ maxWidth: 360 }}>
        <Story />
      </div>
    ),
  ],
  play: async ({ canvasElement }) => {
    await expect(pairOf(canvasElement)).toHaveAttribute('data-count', '2');
    await expect(
      within(canvasElement).getByRole('table', { name: 'Repeated failures' }),
    ).toBeInTheDocument();
  },
};

export const ShareMeters: Story = {
  name: 'Share drawn as meters',
  play: async ({ canvasElement }) => {
    const table = within(canvasElement).getByRole('table', {
      name: 'By category',
    });
    await expect(columnTexts(table, 2)).toEqual(['54%', '22%', '22%', '2%']);
    await expect(table.querySelectorAll('[data-meter-bar]')).toHaveLength(4);
  },
};
