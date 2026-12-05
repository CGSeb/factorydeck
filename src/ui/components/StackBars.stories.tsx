import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, within } from 'storybook/test';
import { type StackBucket, StackBars } from './StackBars.tsx';
import { surfaceFrame } from './story-frame.ts';

const DAYS = [
  'Nov 19',
  'Nov 20',
  'Nov 21',
  'Nov 22',
  'Nov 23',
  'Nov 24',
  'today',
];

function days(counts: readonly (readonly [number, number, number])[]) {
  return DAYS.map((label, index): StackBucket => {
    const [finished, failed, cancelled] = counts[index] ?? [0, 0, 0];
    return {
      label,
      values: [finished, failed, cancelled],
      text: `${String(finished)} finished · ${String(failed)} failed · ${String(cancelled)} cancelled`,
    };
  });
}

const meta = {
  title: 'Components/StackBars',
  component: StackBars,
  decorators: [surfaceFrame],
  args: {
    label: 'Runs by day',
    series: [
      { label: 'Finished', color: 'var(--fd-stage-merged)' },
      { label: 'Failed', color: 'var(--fd-danger)' },
      { label: 'Cancelled', color: 'var(--fd-muted)' },
    ],
    buckets: days([
      [3, 1, 0],
      [0, 0, 0],
      [2, 0, 2],
      [8, 0, 0],
      [1, 1, 1],
      [0, 4, 0],
      [4, 0, 0],
    ]),
    height: 64,
  },
} satisfies Meta<typeof StackBars>;

export default meta;

type Story = StoryObj<typeof meta>;

function stacks(canvasElement: HTMLElement): HTMLElement[] {
  return [...canvasElement.querySelectorAll<HTMLElement>('[data-stack]')];
}

export const ThreeOutcomes: Story = {
  name: 'Three outcomes stacked on one scale',
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(
      [...canvasElement.querySelectorAll('[data-legend] li')].map(
        (item) => item.textContent,
      ),
    ).toEqual(['Finished', 'Failed', 'Cancelled']);
    const all = stacks(canvasElement);
    await expect(all).toHaveLength(7);
    await expect(all[3]).toHaveStyle({ height: '64px' });
    await expect(all[0]).toHaveStyle({ height: '32px' });
    await expect(
      all[0]?.querySelector<HTMLElement>('[data-segment="Failed"]')?.style
        .background,
    ).toBe('var(--fd-danger)');
    await expect(all[1]).toHaveStyle({ height: '2px' });
    await expect(all[1]?.dataset['draw']).toBe('empty');
    const rows = within(canvas.getByRole('table', { name: 'Runs by day' }))
      .getAllByRole('row')
      .map((row) => [...row.children].map((cell) => cell.textContent));
    await expect(rows).toHaveLength(8);
    await expect(rows[0]).toEqual(['', 'Finished', 'Failed', 'Cancelled']);
    await expect(rows[1]).toEqual(['Nov 19', '3', '1', '0']);
  },
};

export const Hover: Story = {
  name: 'Tooltip on hover',
  play: async ({ canvasElement }) => {
    const column =
      canvasElement.querySelectorAll<HTMLElement>('[data-column]')[2];
    if (column === undefined) throw new Error('No column');
    await userEvent.hover(column);
    const tooltip = column.querySelector('[data-tooltip]');
    await expect(
      [...(tooltip?.children ?? [])].map((line) => line.textContent),
    ).toEqual(['Nov 21', '2 finished · 0 failed · 2 cancelled']);
    await expect(
      canvasElement.querySelectorAll<HTMLElement>('[data-column]')[0],
    ).toHaveStyle({ opacity: '0.45' });
  },
};

export const AllZero: Story = {
  name: 'Every bucket at 0',
  args: { buckets: days([]) },
  play: async ({ canvasElement }) => {
    const all = stacks(canvasElement);
    await expect(all).toHaveLength(7);
    for (const stack of all) {
      await expect(stack).toHaveStyle({ height: '2px' });
      await expect(stack.dataset['draw']).toBe('empty');
    }
  },
};
