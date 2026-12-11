import type { Meta, StoryObj } from '@storybook/react-vite';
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
