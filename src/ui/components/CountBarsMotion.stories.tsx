import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect } from 'storybook/test';
import { motionStories, reducedMotionFrame } from './chart-stories.ts';
import { CountBars } from './CountBars.tsx';
import { surfaceFrame } from './story-frame.ts';

const NOUN = { one: 'merged issue', other: 'merged issues' };

function reasons(
  counts: readonly number[],
): { label: string; count: number }[] {
  return counts.map((count, index) => ({
    label: `Reason ${String(index + 1)}`,
    count,
  }));
}

const meta = {
  title: 'Components/CountBars/Motion',
  decorators: [surfaceFrame],
} satisfies Meta;

export default meta;

type Story = StoryObj<typeof meta>;

const stories = motionStories({
  before: <CountBars rows={reasons([6, 4, 2])} total={12} noun={NOUN} />,
  after: <CountBars rows={reasons([6, 3, 2])} total={12} noun={NOUN} />,
  grow: { selector: '[data-bar]', className: 'fd-grow', staggered: true },
  ease: {
    selector: '[data-bar]',
    property: 'width',
    changed: [1],
    unchanged: [0, 2],
  },
});

export const FirstPaintLight: Story = stories.firstPaintLight;
export const FirstPaintDark: Story = stories.firstPaintDark;
export const AfterChangeLight: Story = stories.afterChangeLight;
export const AfterChangeDark: Story = stories.afterChangeDark;

export const TenRowsStagger: Story = {
  name: 'Ten rows, the stagger stops after row 8',
  render: () => (
    <CountBars
      rows={reasons([10, 9, 8, 7, 6, 5, 4, 3, 2, 1])}
      total={55}
      noun={NOUN}
    />
  ),
  play: async ({ canvasElement }) => {
    const delays = [
      ...canvasElement.querySelectorAll<HTMLElement>('[data-bar]'),
    ].map((bar) => bar.style.animationDelay);
    await expect(delays.slice(7)).toEqual([
      'calc(7 * var(--fd-motion-stagger))',
      'calc(8 * var(--fd-motion-stagger))',
      'calc(8 * var(--fd-motion-stagger))',
    ]);
  },
};

export const ReducedMotion: Story = {
  name: 'Reduced motion',
  decorators: [reducedMotionFrame],
  render: () => <CountBars rows={reasons([6, 4, 2])} total={12} noun={NOUN} />,
  play: async ({ canvasElement }) => {
    const bars = [...canvasElement.querySelectorAll<HTMLElement>('[data-bar]')];
    await expect(bars.map((bar) => bar.style.width)).toEqual([
      '50%',
      `${String((4 / 12) * 100)}%`,
      `${String((2 / 12) * 100)}%`,
    ]);
  },
};
