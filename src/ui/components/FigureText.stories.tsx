import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect } from 'storybook/test';
import { FIGURE_CLASS, FigureText } from './FigureText.tsx';

const meta = {
  title: 'Components/FigureText',
  component: FigureText,
  decorators: [
    (Story) => (
      <p style={{ width: '90px' }}>
        <Story />
      </p>
    ),
  ],
} satisfies Meta<typeof FigureText>;

export default meta;

type Story = StoryObj<typeof meta>;

function shownFigures(canvasElement: HTMLElement): string[] {
  return [...canvasElement.querySelectorAll(`.${FIGURE_CLASS}`)].map(
    (figure) => figure.textContent,
  );
}

export const Duration: Story = {
  name: 'Words wrap, the duration stays whole',
  args: { text: 'Open for 20 h 00 min' },
  play: async ({ canvasElement }) => {
    await expect(shownFigures(canvasElement)).toEqual(['20 h 00 min']);
    await expect(canvasElement.textContent).toBe('Open for 20 h 00 min');
  },
};

export const Score: Story = {
  name: 'A score below its threshold',
  args: { text: '72 below threshold' },
  play: async ({ canvasElement }) => {
    await expect(shownFigures(canvasElement)).toEqual(['72']);
  },
};

export const TwoFigures: Story = {
  name: 'An age and a duration',
  args: { text: '1 h ago · 1 h 20 min' },
  play: async ({ canvasElement }) => {
    await expect(shownFigures(canvasElement)).toEqual([
      '1 h ago',
      '1 h 20 min',
    ]);
  },
};

export const NoFigure: Story = {
  name: 'Text without a figure',
  args: { text: 'just now' },
  play: async ({ canvasElement }) => {
    await expect(shownFigures(canvasElement)).toEqual([]);
  },
};
