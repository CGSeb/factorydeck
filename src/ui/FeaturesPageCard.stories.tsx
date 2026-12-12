import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, within } from 'storybook/test';
import {
  checkGroupTables,
  checkNothingClipped,
  groupTableHeadings,
  groupedCard,
} from './components/grouped-story.ts';
import { boardFeatures } from './feature-board-fixtures.ts';
import { APP, featuresLoaderOf } from './feature-fixtures.ts';
import { FeaturesPage } from './FeaturesPage.tsx';
import { ready, routed } from './features-story.ts';

const meta = {
  title: 'FeaturesPage/Card',
  component: FeaturesPage,
  args: { loadFeatures: featuresLoaderOf(boardFeatures) },
  decorators: [routed('/features?period=all')],
} satisfies Meta<typeof FeaturesPage>;

export default meta;

type Story = StoryObj<typeof meta>;

const HEADINGS = [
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

export const SeveralOpenGroups: Story = {
  name: 'One card, one table per open group, Merged folded',
  play: async ({ canvasElement }) => {
    await ready(canvasElement);
    const card = groupedCard(canvasElement, 'Issues');
    const { open, folded } = checkGroupTables(card, HEADINGS);
    await expect(open).toEqual(['In review', 'Working', 'Backlog', 'Unknown']);
    await expect(folded).toEqual(['Merged', 'Closed']);
    const total = within(card).getByRole('table', { name: 'Total' });
    await expect(groupTableHeadings(total)).toEqual([
      'Issue',
      'Sessions',
      'Tokens',
    ]);
    await expect(card.querySelectorAll('.fd-grouped-scroll')).toHaveLength(1);
    await expect(card.querySelector('.fd-role-legend')).not.toBeNull();
  },
};

export const SeveralOpenGroupsDark: Story = {
  ...SeveralOpenGroups,
  name: 'One card, dark theme',
  globals: { theme: 'dark' },
};

export const OneProject: Story = {
  name: 'One project: no Project column in any group',
  parameters: {
    entry: `/features?period=all&project=${encodeURIComponent(APP)}`,
  },
  play: async ({ canvasElement }) => {
    await ready(canvasElement);
    const card = groupedCard(canvasElement, 'Issues');
    const { open } = checkGroupTables(
      card,
      HEADINGS.filter((heading) => heading !== 'Project'),
    );
    await expect(open.length).toBeGreaterThan(1);
    for (const table of card.querySelectorAll('table')) {
      await expect(table.querySelector('col')?.style.width).toBe('38%');
    }
  },
};

export const At360px: Story = {
  name: 'At 360 px, the card scrolls sideways in one box',
  decorators: [
    (Story) => (
      <div style={{ width: '360px', maxWidth: '100%' }}>
        <Story />
      </div>
    ),
  ],
  play: async ({ canvasElement }) => {
    await ready(canvasElement);
    const card = groupedCard(canvasElement, 'Issues');
    const box = card.querySelector<HTMLElement>('.fd-grouped-scroll');
    for (const table of card.querySelectorAll('table')) {
      await expect(box).toContainElement(table);
    }
    for (const heading of card.querySelectorAll('h2')) {
      await expect(box).toContainElement(heading);
    }
  },
};

export const At360pxDark: Story = {
  ...At360px,
  name: 'At 360 px, dark theme',
  globals: { theme: 'dark' },
};

export const AtMinimumWidth: Story = {
  name: 'At the minimum table width, 1040 px: no badge, button or figure clipped or wrapped',
  decorators: [
    (Story) => (
      <div style={{ width: '360px', maxWidth: '100%' }}>
        <Story />
      </div>
    ),
  ],
  play: async ({ canvasElement }) => {
    await ready(canvasElement);
    const card = groupedCard(canvasElement, 'Issues');
    checkGroupTables(card, HEADINGS);
    checkNothingClipped(card);
  },
};
