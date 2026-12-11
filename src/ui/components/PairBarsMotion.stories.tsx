import type { Meta, StoryObj } from '@storybook/react-vite';
import { motionStories } from './chart-stories.ts';
import { type PairBucket, PairBars, type PairSeries } from './PairBars.tsx';
import { surfaceFrame } from './story-frame.ts';

const SERIES: [PairSeries, PairSeries] = [
  { label: 'Reported', color: 'var(--fd-danger)' },
  { label: 'Fixed', color: 'var(--fd-success)' },
];

function buckets(pairs: readonly [number, number][]): PairBucket[] {
  return pairs.map(([first, second], index) => ({
    label: `Day ${String(index + 1)}`,
    first,
    second,
    text: `${String(first)} reported, ${String(second)} fixed`,
  }));
}

const meta = {
  title: 'Components/PairBars/Motion',
  decorators: [surfaceFrame],
} satisfies Meta;

export default meta;

type Story = StoryObj<typeof meta>;

const stories = motionStories({
  before: (
    <PairBars
      label="Bugs per day"
      series={SERIES}
      buckets={buckets([
        [3, 1],
        [2, 2],
      ])}
      height={56}
    />
  ),
  after: (
    <PairBars
      label="Bugs per day"
      series={SERIES}
      buckets={buckets([
        [3, 1],
        [1, 2],
      ])}
      height={56}
    />
  ),
  grow: { selector: '[data-bar]', className: 'fd-grow-up', staggered: false },
  ease: {
    selector: '[data-bar]',
    property: 'height',
    changed: [2],
    unchanged: [0, 1, 3],
  },
});

export const FirstPaintLight: Story = stories.firstPaintLight;
export const FirstPaintDark: Story = stories.firstPaintDark;
export const AfterChangeLight: Story = stories.afterChangeLight;
export const AfterChangeDark: Story = stories.afterChangeDark;
