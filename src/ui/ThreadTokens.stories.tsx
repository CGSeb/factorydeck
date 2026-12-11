import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, within } from 'storybook/test';
import { surfaceFrame } from './components/story-frame.ts';
import { ThreadLegend, ThreadTokensCell } from './ThreadTokens.tsx';
import { splitTokens } from './token-fixtures.ts';

const meta = {
  component: ThreadTokensCell,
  decorators: [surfaceFrame],
  args: {
    counts: splitTokens(4_210_000),
    costUsd: 6.42,
    threadTokens: { mainThread: 3_000_000, subAgents: 1_210_000 },
  },
} satisfies Meta<typeof ThreadTokensCell>;

export default meta;

type Story = StoryObj<typeof meta>;

function parts(canvasElement: HTMLElement): Array<[string, string]> {
  return [
    ...canvasElement.querySelectorAll<HTMLElement>('[data-thread-part]'),
  ].map((part) => [part.dataset['threadPart'] ?? '', part.style.width]);
}

export const Both: Story = {
  name: 'Main thread and sub-agents',
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText('4.2M')).toBeVisible();
    const [main, sub] = parts(canvasElement);
    await expect(main?.[0]).toBe('main');
    await expect(Number.parseFloat(main?.[1] ?? '')).toBeCloseTo(
      (3_000_000 / 4_210_000) * 100,
    );
    await expect(sub?.[0]).toBe('sub');
    const bar = canvasElement.querySelector('.fd-thread-bar');
    await expect(bar).toHaveAttribute('aria-hidden', 'true');
    await expect(bar).toHaveAttribute(
      'title',
      'Main thread 3.0M tokens · Sub-agents 1.2M tokens',
    );
    await expect(
      canvas.getByText('Main thread 3.0M tokens, sub-agents 1.2M tokens'),
    ).toBeInTheDocument();
  },
};

export const MainThreadOnly: Story = {
  name: 'Main thread only',
  args: {
    counts: splitTokens(182_400),
    costUsd: null,
    threadTokens: { mainThread: 182_400, subAgents: 0 },
  },
  play: async ({ canvasElement }) => {
    await expect(parts(canvasElement)).toEqual([['main', '100%']]);
    await expect(
      within(canvasElement).getByText(
        'Main thread 182.4K tokens, sub-agents 0 tokens',
      ),
    ).toBeInTheDocument();
  },
};

export const SubAgentsOnly: Story = {
  name: 'Sub-agents only',
  args: {
    counts: splitTokens(96_000),
    costUsd: 0.4,
    threadTokens: { mainThread: 0, subAgents: 96_000 },
  },
  play: async ({ canvasElement }) => {
    await expect(parts(canvasElement)).toEqual([['sub', '100%']]);
  },
};

export const NoTokens: Story = {
  name: '0 tokens',
  args: {
    counts: splitTokens(0),
    costUsd: null,
    threadTokens: { mainThread: 0, subAgents: 0 },
  },
  play: async ({ canvasElement }) => {
    await expect(canvasElement.querySelector('.fd-thread-bar')).toBeNull();
    await expect(within(canvasElement).queryByText(/^Main thread/)).toBeNull();
  },
};

export const Legend: Story = {
  render: () => <ThreadLegend />,
  play: async ({ canvasElement }) => {
    const items = within(canvasElement).getAllByRole('listitem');
    await expect(items.map((item) => item.textContent)).toEqual([
      'Main thread',
      'Sub-agents',
    ]);
  },
};
