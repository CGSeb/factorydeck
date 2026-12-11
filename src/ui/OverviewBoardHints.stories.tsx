import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn } from 'storybook/test';
import { featureList } from './feature-fixtures.ts';
import { OverviewBoard } from './OverviewBoard.tsx';
import { fullBoardFeatures } from './overview-fixtures.ts';
import { overviewRouter, stagePanel } from './overview-story.ts';

const meta = {
  title: 'OverviewBoard/Hints',
  component: OverviewBoard,
  decorators: [overviewRouter],
  args: {
    features: featureList(fullBoardFeatures, null),
    filters: { period: '7d', project: undefined },
    kind: null,
    onKindChange: fn(),
    now: new Date('2026-01-07T09:13:00.000Z'),
  },
} satisfies Meta<typeof OverviewBoard>;

export default meta;

type Story = StoryObj<typeof meta>;

function hint(canvasElement: HTMLElement): Element | null {
  return stagePanel(canvasElement).querySelector('.fd-overview-stage-hint');
}

export const WorkingHint: Story = {
  name: 'Working hint with the running jobs',
  args: { running: 2 },
  parameters: { entry: '/?period=7d&stage=working' },
  play: async ({ canvasElement }) => {
    await expect(hint(canvasElement)).toHaveTextContent(/^2 jobs running now$/);
  },
};

export const WorkingHintOneJob: Story = {
  name: 'Working hint with one running job',
  args: { running: 1 },
  parameters: { entry: '/?period=7d&stage=working' },
  play: async ({ canvasElement }) => {
    await expect(hint(canvasElement)).toHaveTextContent(/^1 job running now$/);
  },
};

export const WorkingHintNoJob: Story = {
  name: 'Working hint without a running job',
  args: { running: 0 },
  parameters: { entry: '/?period=7d&stage=working' },
  play: async ({ canvasElement }) => {
    await expect(hint(canvasElement)).toHaveTextContent(/^No job running now$/);
  },
};

export const WorkingHintUnknown: Story = {
  name: 'Working hint before the running jobs are known',
  parameters: { entry: '/?period=7d&stage=working' },
  play: async ({ canvasElement }) => {
    await expect(hint(canvasElement)).toBeInTheDocument();
    await expect(hint(canvasElement)).toHaveTextContent(/^$/);
  },
};
