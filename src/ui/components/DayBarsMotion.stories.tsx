import type { Meta, StoryObj } from '@storybook/react-vite';
import { motionStories } from './chart-stories.ts';
import { DayBars } from './DayBars.tsx';
import { surfaceFrame } from './story-frame.ts';

function days(values: readonly number[]): { label: string; value: number }[] {
  return values.map((value, index) => ({
    label: `2026-03-0${String(index + 2)}`,
    value,
  }));
}

const meta = {
  title: 'Components/DayBars/Motion',
  decorators: [surfaceFrame],
} satisfies Meta;

export default meta;

type Story = StoryObj<typeof meta>;

const stories = motionStories({
  before: (
    <DayBars
      label="Launches per day"
      buckets={days([3, 1, 4, 2])}
      color="var(--fd-accent)"
      height={56}
    />
  ),
  after: (
    <DayBars
      label="Launches per day"
      buckets={days([3, 1, 4, 4])}
      color="var(--fd-accent)"
      height={56}
    />
  ),
  grow: {
    selector: '[data-column]',
    className: 'fd-grow-up',
    staggered: false,
  },
  ease: {
    selector: '[data-column]',
    property: 'height',
    changed: [3],
    unchanged: [0, 1, 2],
  },
});

export const FirstPaintLight: Story = stories.firstPaintLight;
export const FirstPaintDark: Story = stories.firstPaintDark;
export const AfterChangeLight: Story = stories.afterChangeLight;
export const AfterChangeDark: Story = stories.afterChangeDark;
