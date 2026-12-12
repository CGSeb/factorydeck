import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import { StatMeter } from './StatMeter.tsx';
import { surfaceFrame } from './story-frame.ts';

function percent(value: number): string {
  return `${String(Math.round(value * 100))}%`;
}

const mergedIssues = { one: 'merged issue', other: 'merged issues' };

const meta = {
  title: 'Components/StatMeter',
  component: StatMeter,
  decorators: [surfaceFrame],
  args: {
    label: 'Merged without a person',
    value: 0.71,
    format: percent,
    kind: 'share',
    n: 14,
    noun: mergedIssues,
    previous: 0.65,
    previousN: 12,
    comparison: 'previous 30 days',
    better: 'higher',
    help: 'Share of the merged issues that merged on their own.',
  },
} satisfies Meta<typeof StatMeter>;

export default meta;

type Story = StoryObj<typeof meta>;

function part(canvasElement: HTMLElement, selector: string): HTMLElement {
  const found = canvasElement.querySelector<HTMLElement>(selector);
  if (found === null) throw new Error(`No ${selector}`);
  return found;
}

export const Value: Story = {
  name: 'A value',
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(part(canvasElement, '[data-value]')).toHaveTextContent('71%');
    await expect(part(canvasElement, '[data-fill]').style.width).toBe('71%');
    await expect(part(canvasElement, '.fd-stat-meter-track')).toHaveAttribute(
      'aria-hidden',
      'true',
    );
    await expect(part(canvasElement, '[data-sample]')).toHaveTextContent(
      'n = 14 merged issues',
    );
    await userEvent.click(
      canvas.getByRole('button', { name: 'About Merged without a person' }),
    );
    await waitFor(() =>
      expect(canvas.getByRole('tooltip')).toHaveTextContent(
        'Share of the merged issues that merged on their own.',
      ),
    );
  },
};

export const ChangeUp: Story = {
  name: 'Change up',
  play: async ({ canvasElement }) => {
    const change = part(canvasElement, '[data-change]');
    await expect(change).toHaveTextContent('▲up 6 pts vs previous 30 days');
    await expect(change.style.color).toBe('var(--fd-success)');
  },
};

export const ChangeDown: Story = {
  name: 'Change down',
  args: { label: 'Right the first time', value: 0.64, previous: 0.68 },
  play: async ({ canvasElement }) => {
    const change = part(canvasElement, '[data-change]');
    await expect(change).toHaveTextContent('▼down 4 pts vs previous 30 days');
    await expect(change.style.color).toBe('var(--fd-danger)');
  },
};

export const NotEnoughData: Story = {
  name: 'Not enough data',
  args: { n: 3 },
  play: async ({ canvasElement }) => {
    await expect(part(canvasElement, '[data-value]')).toHaveTextContent('—');
    await expect(part(canvasElement, '[data-fill]').style.width).toBe('0%');
    await expect(part(canvasElement, '[data-sample]')).toHaveTextContent(
      'Not enough data',
    );
    await expect(canvasElement.querySelector('[data-change]')).toBeNull();
  },
};
