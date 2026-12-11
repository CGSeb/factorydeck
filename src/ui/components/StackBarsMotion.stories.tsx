import type { Meta, StoryObj } from '@storybook/react-vite';
import { motionStories } from './chart-stories.ts';
import type { PairSeries } from './PairBars.tsx';
import { type StackBucket, StackBars } from './StackBars.tsx';
import { surfaceFrame } from './story-frame.ts';

const SERIES: PairSeries[] = [
  { label: 'Merged', color: 'var(--fd-success)' },
  { label: 'Closed', color: 'var(--fd-warning)' },
];

function buckets(values: readonly (readonly number[])[]): StackBucket[] {
  return values.map((pair, index) => ({
    label: `W${String(index + 1)}`,
    values: pair,
    text: `${String(pair.reduce((sum, value) => sum + value, 0))} issues`,
  }));
}

const meta = {
  title: 'Components/StackBars/Motion',
  decorators: [surfaceFrame],
} satisfies Meta;

export default meta;

type Story = StoryObj<typeof meta>;

const stories = motionStories({
  before: (
    <StackBars
      label="Outcomes per week"
      series={SERIES}
      buckets={buckets([
        [2, 1],
        [3, 1],
        [1, 1],
      ])}
      height={56}
    />
  ),
  after: (
    <StackBars
      label="Outcomes per week"
      series={SERIES}
      buckets={buckets([
        [2, 1],
        [3, 1],
        [2, 1],
      ])}
      height={56}
    />
  ),
  grow: { selector: '[data-stack]', className: 'fd-grow-up', staggered: false },
  ease: {
    selector: '[data-stack]',
    property: 'height',
    changed: [2],
    unchanged: [0, 1],
  },
});

export const FirstPaintLight: Story = stories.firstPaintLight;
export const FirstPaintDark: Story = stories.firstPaintDark;
export const AfterChangeLight: Story = stories.afterChangeLight;
export const AfterChangeDark: Story = stories.afterChangeDark;
