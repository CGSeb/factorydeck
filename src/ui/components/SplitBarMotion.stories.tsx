import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect } from 'storybook/test';
import type { ChartSegment } from './chart-math.ts';
import { motionStories } from './chart-stories.ts';
import { SplitBar } from './SplitBar.tsx';
import { surfaceFrame } from './story-frame.ts';

const KINDS = [
  { label: 'Cache read', color: 'var(--fd-kind-cache-read)' },
  { label: 'Cache write', color: 'var(--fd-kind-cache-write)' },
  { label: 'Input', color: 'var(--fd-kind-input)' },
  { label: 'Output', color: 'var(--fd-kind-output)' },
];

function kinds(values: readonly number[]): ChartSegment[] {
  return KINDS.map((kind, index) => ({ ...kind, value: values[index] ?? 0 }));
}

const meta = {
  title: 'Components/SplitBar/Motion',
  decorators: [surfaceFrame],
} satisfies Meta;

export default meta;

type Story = StoryObj<typeof meta>;

const stories = motionStories({
  before: (
    <SplitBar
      label="Tokens by kind"
      height="medium"
      segments={kinds([301, 58, 9, 44])}
    />
  ),
  after: (
    <SplitBar
      label="Tokens by kind"
      height="medium"
      segments={kinds([301, 44, 9, 58])}
    />
  ),
  grow: {
    selector: '[data-split-track]',
    className: 'fd-grow',
    staggered: false,
  },
  ease: {
    selector: '[data-segment]',
    property: 'flex',
    transitioned: 'flex-grow',
    changed: [1, 3],
    unchanged: [0, 2],
  },
});

export const FirstPaintLight: Story = stories.firstPaintLight;
export const FirstPaintDark: Story = stories.firstPaintDark;
export const AfterChangeLight: Story = stories.afterChangeLight;
export const AfterChangeDark: Story = stories.afterChangeDark;

export const StaggeredRows: Story = {
  name: 'Rows of a table, the stagger stops after row 8',
  render: () => (
    <div>
      {Array.from({ length: 10 }, (_, row) => (
        <SplitBar
          key={row}
          label={`Tokens by role for row ${String(row + 1)}`}
          height="thin"
          row={row}
          segments={kinds([3, 2, 1, 1])}
        />
      ))}
    </div>
  ),
  play: async ({ canvasElement }) => {
    const delays = [
      ...canvasElement.querySelectorAll<HTMLElement>('[data-split-track]'),
    ].map((track) => track.style.animationDelay);
    await expect(delays.slice(0, 2)).toEqual([
      'calc(0 * var(--fd-motion-stagger))',
      'calc(1 * var(--fd-motion-stagger))',
    ]);
    await expect(delays.slice(7)).toEqual([
      'calc(7 * var(--fd-motion-stagger))',
      'calc(8 * var(--fd-motion-stagger))',
      'calc(8 * var(--fd-motion-stagger))',
    ]);
  },
};
