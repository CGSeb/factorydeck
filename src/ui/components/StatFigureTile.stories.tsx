import type { Meta, StoryObj } from '@storybook/react-vite';
import type { ReactElement } from 'react';
import { expect, userEvent, within } from 'storybook/test';
import { CHANGE_DATA, DARK, DataChange, LIGHT } from './chart-stories.ts';
import { StatFigure, type StatFigureProps } from './StatFigure.tsx';
import { surfaceFrame } from './story-frame.ts';

function percent(value: number): string {
  return `${String(Math.round(value * 100))}%`;
}

const FIGURE: StatFigureProps = {
  label: 'Merged without a person',
  value: 0.71,
  format: percent,
  kind: 'share',
  n: 14,
  noun: { one: 'merged issue', other: 'merged issues' },
  previous: 0.65,
  previousN: 12,
  comparison: 'previous 30 days',
  help: 'Share of merged issues no person had to touch.',
};

function tile(canvasElement: HTMLElement): HTMLElement {
  const value = canvasElement.querySelector('[data-value]');
  if (!(value?.parentElement instanceof HTMLElement)) {
    throw new Error('No tile');
  }
  return value.parentElement;
}

function sampleRow(canvasElement: HTMLElement): string[] {
  const row = canvasElement.querySelector('[data-sample-row]');
  return [...(row?.children ?? [])].map((part) =>
    part.hasAttribute('data-change') ? 'change' : (part.textContent ?? ''),
  );
}

async function expectTile({
  canvasElement,
}: {
  canvasElement: HTMLElement;
}): Promise<void> {
  const box = tile(canvasElement);
  await expect(box.style.background).toBe('var(--fd-surface-2)');
  await expect(box.style.borderRadius).toBe('12px');
  await expect(box.style.padding).toBe('14px');
  await expect(sampleRow(canvasElement)).toEqual([
    'n = 14 merged issues',
    'change',
  ]);
  await expect(
    within(canvasElement).getByRole('button', {
      name: 'About Merged without a person',
    }),
  ).toBeVisible();
}

function Narrow({ children }: { children: ReactElement }): ReactElement {
  return <div style={{ width: '150px' }}>{children}</div>;
}

const meta = {
  title: 'Components/StatFigure/Tile',
  decorators: [surfaceFrame],
} satisfies Meta;

export default meta;

type Story = StoryObj<typeof meta>;

export const FirstPaintLight: Story = {
  name: 'First paint, light',
  globals: LIGHT,
  render: () => <StatFigure {...FIGURE} />,
  play: expectTile,
};

export const FirstPaintDark: Story = {
  name: 'First paint, dark',
  globals: DARK,
  render: () => <StatFigure {...FIGURE} />,
  play: expectTile,
};

export const WithNote: Story = {
  name: 'With a note',
  render: () => <StatFigure {...FIGURE} note="2 still waiting for a person" />,
  play: async ({ canvasElement }) => {
    const note = canvasElement.querySelector('[data-note]');
    await expect(note?.textContent).toBe('2 still waiting for a person');
    await expect(note?.parentElement).toBe(tile(canvasElement));
  },
};

export const NotEnoughData: Story = {
  name: 'Not enough data',
  render: () => <StatFigure {...FIGURE} n={3} />,
  play: async ({ canvasElement }) => {
    await expect(sampleRow(canvasElement)).toEqual(['Not enough data']);
    await expect(canvasElement.querySelector('[data-value]')?.textContent).toBe(
      '—',
    );
  },
};

export const NarrowWraps: Story = {
  name: 'Narrow tile, the line wraps',
  render: () => (
    <Narrow>
      <StatFigure {...FIGURE} />
    </Narrow>
  ),
  play: async ({ canvasElement }) => {
    const row = canvasElement.querySelector<HTMLElement>('[data-sample-row]');
    await expect(row?.style.flexWrap).toBe('wrap');
  },
};

function changed(globals: { theme: string }, name: string): Story {
  return {
    name,
    globals,
    render: () => (
      <DataChange
        before={<StatFigure {...FIGURE} />}
        after={<StatFigure {...FIGURE} value={0.79} n={15} />}
      />
    ),
    play: async ({ canvasElement }) => {
      const before = tile(canvasElement);
      await userEvent.click(
        within(canvasElement).getByRole('button', { name: CHANGE_DATA }),
      );
      await expect(tile(canvasElement)).toBe(before);
      await expect(
        canvasElement.querySelector('[data-value]')?.textContent,
      ).toBe('79%');
      await expect(sampleRow(canvasElement)[0]).toBe('n = 15 merged issues');
    },
  };
}

export const AfterChangeLight: Story = changed(
  LIGHT,
  'After a data change, light',
);
export const AfterChangeDark: Story = changed(
  DARK,
  'After a data change, dark',
);
