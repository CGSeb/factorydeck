import type { Meta, StoryObj } from '@storybook/react-vite';
import { MemoryRouter } from 'react-router';
import { expect, fn, userEvent, within } from 'storybook/test';
import type { BugGroup } from '../bugs/types.ts';
import { BUGS_NOW, someBugs } from './bug-fixtures.ts';
import { groupHeaders } from './bugs-story.ts';
import { FIRST_SHOWN_ROWS } from './bugs-view.ts';
import { BugsTable } from './BugsTable.tsx';
import { rowHeaders } from './features-story.ts';
import type { GroupFoldView } from './group-folds.ts';

const onToggle = fn();

function foldedFixed(group: BugGroup): GroupFoldView {
  return { expanded: group !== 'fixed', onToggle };
}

const meta = {
  component: BugsTable,
  args: {
    list: someBugs,
    groups: ['open', 'fixing', 'fixed'],
    view: {
      filters: { period: '7d', project: undefined },
      stage: null,
      now: BUGS_NOW,
      shown: FIRST_SHOWN_ROWS,
      onMore: fn(),
      foldOf: foldedFixed,
    },
  },
  decorators: [
    (Story) => (
      <MemoryRouter>
        <Story />
      </MemoryRouter>
    ),
  ],
} satisfies Meta<typeof BugsTable>;

export default meta;

type Story = StoryObj<typeof meta>;

export const FixedFolded: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(groupHeaders(canvasElement)).toEqual([
      'Open2',
      'Fixing2',
      'Fixed5',
    ]);
    await expect(rowHeaders(canvasElement)).toHaveLength(4);
    await userEvent.click(canvas.getByRole('button', { name: 'Fixed 5' }));
    await expect(onToggle).toHaveBeenCalled();
  },
};

const onMore = fn();

export const OneGroupWithShowMore: Story = {
  args: {
    groups: ['fixed'],
    view: {
      filters: { period: '7d', project: undefined },
      stage: 'fixed',
      now: BUGS_NOW,
      shown: { ...FIRST_SHOWN_ROWS, fixed: 2 },
      onMore,
      foldOf: () => ({ expanded: true }),
    },
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(groupHeaders(canvasElement)).toEqual(['Fixed5']);
    await expect(canvas.queryByRole('button', { name: /^Fixed/ })).toBeNull();
    await expect(rowHeaders(canvasElement)).toHaveLength(2);
    await expect(canvas.getByText('2 of 5')).toBeVisible();
    await userEvent.click(canvas.getByRole('button', { name: 'Show more' }));
    await expect(onMore).toHaveBeenCalledWith('fixed');
  },
};
