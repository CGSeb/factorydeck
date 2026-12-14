import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect } from 'storybook/test';
import { surfaceFrame } from './story-frame.ts';
import { SwatchTooltip } from './SwatchTooltip.tsx';

const meta = {
  title: 'Components/SwatchTooltip',
  component: SwatchTooltip,
  decorators: [surfaceFrame],
  args: {
    anchor: { x: 160, top: 80 },
    label: 'build-feature',
    color: 'var(--fd-accent)',
    value: '62% of 13M tokens',
  },
} satisfies Meta<typeof SwatchTooltip>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Shown: Story = {
  play: async ({ canvasElement }) => {
    const tooltip = canvasElement.querySelector<HTMLElement>('[data-tooltip]');
    await expect(tooltip).toHaveStyle({
      position: 'fixed',
      left: '160px',
      top: '80px',
    });
    await expect(
      [...(tooltip?.children ?? [])].map((line) => line.textContent),
    ).toEqual(['build-feature', '62% of 13M tokens']);
  },
};
