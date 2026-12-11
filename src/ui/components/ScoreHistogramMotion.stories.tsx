import type { Meta, StoryObj } from '@storybook/react-vite';
import { motionStories } from './chart-stories.ts';
import { ScoreHistogram } from './ScoreHistogram.tsx';
import type { ScoreReport } from './stats-math.ts';
import { surfaceFrame } from './story-frame.ts';

function reports(scores: readonly number[]): ScoreReport[] {
  return scores.map((score, index) => ({
    score,
    threshold: 80,
    time: new Date(2026, 2, 2 + index).toISOString(),
  }));
}

const meta = {
  title: 'Components/ScoreHistogram/Motion',
  decorators: [surfaceFrame],
} satisfies Meta;

export default meta;

type Story = StoryObj<typeof meta>;

const stories = motionStories({
  before: (
    <ScoreHistogram
      label="Scores"
      reports={reports([82, 82, 82, 91, 91, 71])}
    />
  ),
  after: (
    <ScoreHistogram
      label="Scores"
      reports={reports([82, 82, 82, 91, 91, 91, 71])}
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
    changed: [18],
    unchanged: [0, 14, 16],
  },
});

export const FirstPaintLight: Story = stories.firstPaintLight;
export const FirstPaintDark: Story = stories.firstPaintDark;
export const AfterChangeLight: Story = stories.afterChangeLight;
export const AfterChangeDark: Story = stories.afterChangeDark;
