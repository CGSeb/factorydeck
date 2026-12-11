import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, userEvent, within } from 'storybook/test';
import { featureList } from './feature-fixtures.ts';
import { OverviewBoard } from './OverviewBoard.tsx';
import { fullBoardFeatures, readyStageFeatures } from './overview-fixtures.ts';
import {
  address,
  overviewRouter,
  rowTitles,
  stageButton,
  stagePanel,
} from './overview-story.ts';

const meta = {
  title: 'OverviewBoard/Stage parameter',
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

function heading(canvasElement: HTMLElement): HTMLElement {
  return within(stagePanel(canvasElement)).getByRole('heading', { level: 2 });
}

export const PickAStage: Story = {
  name: 'Pressing a stage changes the URL and the list',
  parameters: { entry: '/?period=7d&project=demo&kind=bug&milestone=2.1' },
  play: async ({ canvasElement }) => {
    await userEvent.click(stageButton(canvasElement, 'Working'));
    await expect(address(canvasElement)).toHaveTextContent(
      '/?period=7d&project=demo&kind=bug&milestone=2.1&stage=working',
    );
    await expect(heading(canvasElement)).toHaveTextContent(/^Working$/);
    await expect(rowTitles(stagePanel(canvasElement))).toEqual([
      '#57 Dark mode',
      '#58 Typed errors',
    ]);
    await userEvent.click(stageButton(canvasElement, 'Working'));
    await expect(address(canvasElement)).toHaveTextContent(
      '/?period=7d&project=demo&kind=bug&milestone=2.1&stage=working',
    );
    await userEvent.click(stageButton(canvasElement, 'Ready'));
    await expect(address(canvasElement)).toHaveTextContent(
      '/?period=7d&project=demo&kind=bug&milestone=2.1',
    );
  },
};

export const StageFromTheUrl: Story = {
  name: 'Stage from the URL, the first of a repeated one',
  parameters: { entry: '/?period=7d&stage=in-review&stage=merged' },
  play: async ({ canvasElement }) => {
    await expect(stageButton(canvasElement, 'In review')).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    await expect(rowTitles(stagePanel(canvasElement))).toEqual([
      '#61 Bulk import',
      '#60 Retry policy',
    ]);
  },
};

export const UnknownStage: Story = {
  name: 'Unknown stage means Ready',
  args: { features: featureList(readyStageFeatures, null) },
  parameters: { entry: '/?period=7d&stage=Merged' },
  play: async ({ canvasElement }) => {
    await expect(stageButton(canvasElement, 'Ready')).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    await expect(rowTitles(stagePanel(canvasElement))).toEqual([
      '#94 Bulk tags',
      '#93 Search box',
    ]);
  },
};
