import type { Meta, StoryObj } from '@storybook/react-vite';
import type { ReactElement } from 'react';
import { expect } from 'storybook/test';
import { motionStories, reducedMotionFrame } from './chart-stories.ts';
import type { TrendBucket } from './stats-math.ts';
import { surfaceFrame } from './story-frame.ts';
import { TrendBars } from './TrendBars.tsx';

function weeks(counts: readonly number[]): TrendBucket[] {
  return counts.map((value, index) => ({
    label: `W${String(index + 1)}`,
    value,
    text: `${String(value)} merged`,
  }));
}

function chart(counts: readonly number[]): ReactElement {
  return (
    <TrendBars
      label="Merged per week"
      buckets={weeks(counts)}
      scale="count"
      color="var(--fd-success)"
      height={64}
    />
  );
}

const meta = {
  title: 'Components/TrendBars/Motion',
  decorators: [surfaceFrame],
} satisfies Meta;

export default meta;

type Story = StoryObj<typeof meta>;

const stories = motionStories({
  before: chart([4, 2, 6, 3]),
  after: chart([4, 5, 6, 3]),
  grow: {
    selector: '[data-column]',
    className: 'fd-grow-up',
    staggered: false,
  },
  ease: {
    selector: '[data-column]',
    property: 'height',
    changed: [1],
    unchanged: [0, 2, 3],
  },
});

export const FirstPaintLight: Story = stories.firstPaintLight;
export const FirstPaintDark: Story = stories.firstPaintDark;
export const AfterChangeLight: Story = stories.afterChangeLight;
export const AfterChangeDark: Story = stories.afterChangeDark;

export const ReducedMotion: Story = {
  name: 'Reduced motion',
  decorators: [reducedMotionFrame],
  render: () => chart([4, 2, 6, 3]),
  play: async ({ canvasElement }) => {
    const heights = [
      ...canvasElement.querySelectorAll<HTMLElement>('[data-column]'),
    ].map((column) => column.style.height);
    await expect(heights[2]).toBe('64px');
  },
};
