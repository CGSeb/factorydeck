import type { Meta, StoryObj } from '@storybook/react-vite';
import type { ReactElement } from 'react';
import { expect } from 'storybook/test';
import {
  DARK,
  DataChange,
  LIGHT,
  expectEasesAfterChange,
} from './chart-stories.ts';
import { type RangeItem, RangeStrip } from './RangeStrip.tsx';
import { surfaceFrame } from './story-frame.ts';

function items(values: readonly number[]): RangeItem[] {
  return values.map((value, index) => ({
    label: `#${String(index + 1)}`,
    value,
    href: `/issues/${String(index + 1)}`,
  }));
}

function format(value: number): string {
  return `${value.toFixed(1)} d`;
}

const BEFORE = [1, 2, 3, 4, 5, 6];
const AFTER = [1, 2, 3.5, 4, 5, 6];

function strip(values: readonly number[]): ReactElement {
  return <RangeStrip label="Lead time" items={items(values)} format={format} />;
}

const meta = {
  title: 'Components/RangeStrip/Motion',
  decorators: [surfaceFrame],
} satisfies Meta;

export default meta;

type Story = StoryObj<typeof meta>;

async function expectDots({
  canvasElement,
}: {
  canvasElement: HTMLElement;
}): Promise<void> {
  await expect(canvasElement.querySelectorAll('[data-dot]')).toHaveLength(6);
}

async function expectMoves({
  canvasElement,
}: {
  canvasElement: HTMLElement;
}): Promise<void> {
  await expectEasesAfterChange(canvasElement, {
    selector: '[data-dot]',
    property: 'left',
    changed: [2],
    unchanged: [0, 5],
  });
}

export const FirstPaintLight: Story = {
  name: 'First paint, light',
  globals: LIGHT,
  render: () => strip(BEFORE),
  play: expectDots,
};

export const FirstPaintDark: Story = {
  name: 'First paint, dark',
  globals: DARK,
  render: () => strip(BEFORE),
  play: expectDots,
};

export const AfterChangeLight: Story = {
  name: 'After a data change, light',
  globals: LIGHT,
  render: () => <DataChange before={strip(BEFORE)} after={strip(AFTER)} />,
  play: expectMoves,
};

export const AfterChangeDark: Story = {
  name: 'After a data change, dark',
  globals: DARK,
  render: () => <DataChange before={strip(BEFORE)} after={strip(AFTER)} />,
  play: expectMoves,
};
