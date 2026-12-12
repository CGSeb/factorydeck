import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, userEvent, within } from 'storybook/test';
import { GroupStrip, type GroupStripProps } from './GroupStrip.tsx';
import { cellOf } from './group-strip-story.ts';

const STAGE_ITEMS: GroupStripProps<string>['items'] = [
  {
    group: 'ready',
    label: 'Ready',
    marker: { stage: 'ready' },
    count: 2,
    tokens: {
      counts: {
        input: 20_000,
        output: 80_000,
        cacheRead: 900_000,
        cacheWrite: 200_000,
      },
      costUsd: 1.84,
    },
  },
  {
    group: 'working',
    label: 'Working',
    marker: { stage: 'working' },
    count: 2,
  },
  {
    group: 'in-review',
    label: 'In review',
    marker: { stage: 'in-review' },
    count: 3,
  },
  { group: 'merged', label: 'Merged', marker: { stage: 'merged' }, count: 11 },
];

const meta = {
  component: GroupStrip,
  args: { label: 'Stages', value: null, onChange: fn(), items: STAGE_ITEMS },
} satisfies Meta<typeof GroupStrip<string>>;

export default meta;

type Story = StoryObj<typeof meta>;

const At360px: Story = {
  decorators: [
    (Story) => (
      <div style={{ width: '360px', maxWidth: '100%' }}>
        <Story />
      </div>
    ),
  ],
};

export const NoSelectionDark: Story = {
  name: 'No selection, dark',
  globals: { theme: 'dark' },
  play: async ({ canvasElement }) => {
    await expect(
      within(canvasElement).getByRole('group', { name: 'Stages' }),
    ).toHaveAttribute('data-chosen', 'false');
    await expect(
      canvasElement.querySelector('[data-selected="true"]'),
    ).toBeNull();
  },
};

export const At360pxDark: Story = {
  ...At360px,
  name: 'At 360 px, dark, with a selection',
  args: { value: 'merged' },
  globals: { theme: 'dark' },
};

export const FocusOnSelectedCell: Story = {
  name: 'Focus on the selected cell',
  args: { value: 'working' },
  play: async ({ canvasElement }) => {
    const working = within(canvasElement).getByRole('button', {
      name: 'Working 2',
    });
    await userEvent.tab();
    await userEvent.tab();
    await userEvent.tab();
    await expect(working).toHaveFocus();
    await expect(cellOf(canvasElement, 'Working 2')).toHaveAttribute(
      'data-selected',
      'true',
    );
  },
};

export const HoverOnUnselectedCell: Story = {
  name: 'Hover on a cell that is not selected',
  args: { value: 'working' },
  play: async ({ canvasElement }) => {
    const ready = within(canvasElement).getByRole('button', {
      name: 'Ready 2',
    });
    await userEvent.hover(ready);
    await expect(ready).toHaveAttribute('aria-pressed', 'false');
  },
};

export const HoverOnUnselectedCellDark: Story = {
  ...HoverOnUnselectedCell,
  name: 'Hover on a cell that is not selected, dark',
  globals: { theme: 'dark' },
};
