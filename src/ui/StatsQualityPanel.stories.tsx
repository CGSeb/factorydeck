import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, within } from 'storybook/test';
import { qualityOf, qualityResponse } from './stats-fixtures.ts';
import { qualityLoaded } from './stats-story.ts';
import { StatsQualityPanel } from './StatsQualityPanel.tsx';

const meta = {
  component: StatsQualityPanel,
  args: { response: qualityResponse(qualityOf()), period: '30d' },
} satisfies Meta<typeof StatsQualityPanel>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Loaded: Story = {
  play: async ({ canvasElement }) => {
    await qualityLoaded(canvasElement);
    await expect(
      within(canvasElement).getByRole('heading', { name: 'Quality' }),
    ).toBeVisible();
  },
};

export const Loading: Story = {
  args: { response: undefined },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(
      canvas.getByRole('heading', { name: 'Quality' }),
    ).toBeVisible();
    await expect(
      canvas.getByRole('status', { name: 'Loading' }),
    ).toBeInTheDocument();
  },
};

export const Unreachable: Story = {
  args: { response: { status: 'unreachable', refreshSeconds: 60 } },
  play: async ({ canvasElement }) => {
    await expect(
      within(canvasElement).getByText(/Database unreachable/),
    ).toBeVisible();
  },
};
