import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, within } from 'storybook/test';
import type { SessionSummary } from '../sessions/types.ts';
import {
  inactiveSession,
  listLoader,
  waitingSession,
  workingSession,
} from './session-fixtures.ts';
import { SessionsPage } from './SessionsPage.tsx';
import { sessionsRouted } from './sessions-story.ts';
import { splitTokens } from './token-fixtures.ts';

const meta = {
  component: SessionsPage,
  decorators: [sessionsRouted],
} satisfies Meta<typeof SessionsPage>;

export default meta;

type Story = StoryObj<typeof meta>;

function session(
  id: string,
  title: string,
  mainThread: number,
  subAgents: number,
): SessionSummary {
  const tokens = mainThread + subAgents;
  return {
    ...waitingSession,
    id: `${id}-0000-4000-8000-000000000000`,
    title,
    tokens,
    tokenCounts: splitTokens(tokens),
    threadTokens: { mainThread, subAgents },
  };
}

const SPLITS = [
  workingSession,
  session('b0000001', 'Both threads', 60_000, 40_000),
  session('b0000002', 'Main thread only', 25_000, 0),
  session('b0000003', 'Sub-agents only', 0, 18_000),
  session('b0000004', 'No tokens', 0, 0),
];

function row(canvasElement: HTMLElement, title: string): HTMLElement {
  const link = within(canvasElement).getByRole('link', { name: title });
  const tr = link.closest('tr');
  if (tr === null) throw new Error(`No row for ${title}`);
  return tr;
}

function partsOf(tr: HTMLElement): string[] {
  return [...tr.querySelectorAll<HTMLElement>('[data-thread-part]')].map(
    (part) => `${part.dataset['threadPart'] ?? ''} ${part.style.width}`,
  );
}

export const SplitBars: Story = {
  name: 'Split bars: both, main thread only, sub-agents only, 0 tokens',
  args: { loadSessions: listLoader(SPLITS) },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findByRole('link', { name: 'Both threads' });
    await expect(partsOf(row(canvasElement, 'Both threads'))).toEqual([
      'main 60%',
      'sub 40%',
    ]);
    await expect(partsOf(row(canvasElement, 'Main thread only'))).toEqual([
      'main 100%',
    ]);
    await expect(partsOf(row(canvasElement, 'Sub-agents only'))).toEqual([
      'sub 100%',
    ]);
    const empty = row(canvasElement, 'No tokens');
    await expect(empty.querySelector('.fd-thread-bar')).toBeNull();
    await expect(
      within(row(canvasElement, 'Both threads')).getByText(
        'Main thread 60.0K tokens, sub-agents 40.0K tokens',
      ),
    ).toBeInTheDocument();
    const legend = canvasElement.querySelector('.fd-thread-legend');
    await expect(legend).toHaveTextContent('Main threadSub-agents');
  },
};

export const WorkingPulse: Story = {
  name: 'Pulse dot on Working rows only',
  args: { loadSessions: listLoader(SPLITS) },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const working = await canvas.findByRole('link', {
      name: 'Add the export button',
    });
    const dot = working.querySelector('.fd-pulse');
    await expect(dot).toHaveAttribute('aria-hidden', 'true');
    await expect(
      row(canvasElement, 'Both threads').querySelector('.fd-pulse'),
    ).toBeNull();
    await expect(
      canvas.getByRole('group', { name: 'States' }).querySelector('.fd-pulse'),
    ).toBeNull();
  },
};

export const NoBarNoLegend: Story = {
  name: 'No legend when no row shows a bar',
  args: {
    loadSessions: listLoader([
      session('b0000004', 'No tokens', 0, 0),
      { ...inactiveSession },
    ]),
  },
  play: async ({ canvasElement }) => {
    await within(canvasElement).findByRole('link', { name: 'No tokens' });
    await expect(canvasElement.querySelector('.fd-thread-bar')).toBeNull();
    await expect(canvasElement.querySelector('.fd-thread-legend')).toBeNull();
  },
};
