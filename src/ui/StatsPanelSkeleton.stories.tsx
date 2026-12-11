import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, within } from 'storybook/test';
import { surfaceFrame } from './components/story-frame.ts';
import {
  StatsJobsSkeleton,
  StatsPanelSkeleton,
} from './StatsPanelSkeleton.tsx';

const meta = {
  component: StatsPanelSkeleton,
  decorators: [
    (Story) => (
      <>
        <p>Above the chart</p>
        <Story />
      </>
    ),
    surfaceFrame,
  ],
  args: { tiles: 3 },
} satisfies Meta<typeof StatsPanelSkeleton>;

export default meta;

type Story = StoryObj<typeof meta>;

function cards(canvasElement: HTMLElement): number {
  return canvasElement.querySelectorAll('.fd-skeleton-card').length;
}

export const ThreeTiles: Story = {
  name: 'Three tiles and a chart',
  play: async ({ canvasElement }) => {
    await expect(
      within(canvasElement).getByRole('status', { name: 'Loading' }),
    ).toBeInTheDocument();
    await expect(cards(canvasElement)).toBe(4);
  },
};

export const FourTiles: Story = {
  name: 'Four tiles and a chart',
  args: { tiles: 4 },
  play: async ({ canvasElement }) => {
    await expect(cards(canvasElement)).toBe(5);
  },
};

export const Jobs: Story = {
  name: 'Jobs: six tiles, a chart and rows',
  render: () => <StatsJobsSkeleton />,
  play: async ({ canvasElement }) => {
    await expect(cards(canvasElement)).toBe(7);
    await expect(
      canvasElement.querySelectorAll('.fd-skeleton-row').length,
    ).toBe(5);
  },
};
