import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import type { FlowBucket } from '../stats/types.ts';
import { flowOf, flowResponse } from './flow-fixtures.ts';
import { OverviewHealth } from './OverviewHealth.tsx';
import {
  autonomyOf,
  autonomyResponse,
  qualityOf,
  qualityResponse,
} from './stats-fixtures.ts';

const UNREACHABLE = { status: 'unreachable', refreshSeconds: 3600 } as const;

const meta = {
  component: OverviewHealth,
  args: {
    autonomy: autonomyResponse(autonomyOf()),
    quality: qualityResponse(qualityOf()),
    flow: flowResponse(flowOf()),
    period: '30d',
    statsHref: '/stats?period=30d',
    now: new Date('2026-11-24T12:00:00Z'),
  },
} satisfies Meta<typeof OverviewHealth>;

export default meta;

type Story = StoryObj<typeof meta>;

function withoutPrevious<T extends { previous?: unknown }>(stats: T): T {
  const copy = { ...stats };
  delete copy.previous;
  return copy;
}

function meter(canvasElement: HTMLElement, label: string): HTMLElement {
  const found = within(canvasElement)
    .getByText(label)
    .closest('.fd-stat-meter');
  if (!(found instanceof HTMLElement)) throw new Error(`No meter ${label}`);
  return found;
}

function caption(canvasElement: HTMLElement): string | null {
  return (
    canvasElement.querySelector('.fd-overview-health-caption')?.textContent ??
    null
  );
}

function days(merged: readonly number[]): FlowBucket[] {
  return merged.map((count, index) => ({
    start: `2026-11-${String(20 + index)}`,
    merged: count,
  }));
}

function dailyFlow(merged: readonly number[]) {
  return flowResponse(flowOf({ unit: 'day', buckets: days(merged) }));
}

export const Values: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(
      canvas.getByRole('heading', { level: 2, name: 'Health' }),
    ).toBeVisible();
    await expect(canvas.getByRole('link', { name: 'Stats' })).toHaveAttribute(
      'href',
      '/stats?period=30d',
    );
    const merged = meter(canvasElement, 'Merged without a person');
    await expect(merged).toHaveTextContent('75%');
    await expect(merged).toHaveTextContent('n = 24 merged issues');
    await expect(merged).toHaveTextContent('vs previous 30 days');
    await expect(
      merged.querySelector<HTMLElement>('[data-fill]')?.style.width,
    ).toBe('75%');
    const first = meter(canvasElement, 'Right the first time');
    await expect(first).toHaveTextContent('merged issues with a report');
    await expect(
      canvas.queryByRole('heading', { name: 'Merged per week' }),
    ).toBeNull();
    await expect(
      canvas.getByRole('table', { name: 'Merged per week' }),
    ).toBeInTheDocument();
    await userEvent.click(
      canvas.getByRole('button', { name: 'About Merged without a person' }),
    );
    await waitFor(() =>
      expect(
        canvas.getByText(/merged on its own: no spec question/),
      ).toBeVisible(),
    );
  },
};

export const NotEnoughData: Story = {
  name: 'Not enough data',
  args: {
    autonomy: autonomyResponse(
      autonomyOf({
        current: {
          merged: 3,
          mergedWithoutPerson: 2,
          mergedAfterPerson: 1,
          mergedByPerson: 0,
          mergedAfterQuestion: 0,
          stopWaitsMs: [],
        },
      }),
    ),
    quality: qualityResponse(
      qualityOf({
        current: {
          merged: 3,
          mergedWithReport: 2,
          firstPassed: 1,
          roundsSum: 0,
          roundsCount: 0,
          gainSum: 0,
          gainCount: 0,
        },
      }),
    ),
  },
  play: async ({ canvasElement }) => {
    await expect(
      within(canvasElement).getAllByText('Not enough data'),
    ).toHaveLength(2);
    const merged = meter(canvasElement, 'Merged without a person');
    await expect(merged.querySelector('[data-value]')).toHaveTextContent('—');
    await expect(
      merged.querySelector<HTMLElement>('[data-fill]')?.style.width,
    ).toBe('0%');
    await expect(canvasElement.querySelector('[data-change]')).toBeNull();
  },
};

export const NoChangeLine: Story = {
  name: 'No change line',
  args: {
    period: 'all',
    autonomy: autonomyResponse(withoutPrevious(autonomyOf())),
    quality: qualityResponse(withoutPrevious(qualityOf())),
  },
  play: async ({ canvasElement }) => {
    await expect(
      within(canvasElement).queryByText(/vs previous/),
    ).not.toBeInTheDocument();
  },
};

export const BusiestBar: Story = {
  name: 'Caption with a busiest bar',
  args: { period: '7d', flow: dailyFlow([2, 3, 1, 4, 2]) },
  play: async ({ canvasElement }) => {
    await expect(caption(canvasElement)).toBe(
      'Merged per day, Nov 20 to today · busiest Nov 23',
    );
    await expect(
      within(canvasElement).getByRole('table', { name: 'Merged per day' }),
    ).toBeInTheDocument();
  },
};

export const BusiestTie: Story = {
  name: 'Caption with a tie',
  args: { period: '7d', flow: dailyFlow([4, 1, 4, 0, 2]) },
  play: async ({ canvasElement }) => {
    await expect(caption(canvasElement)).toBe(
      'Merged per day, Nov 20 to today · busiest Nov 22',
    );
  },
};

export const AllZero: Story = {
  name: 'Caption with every bar at 0',
  args: { period: '7d', flow: dailyFlow([0, 0, 0, 0, 0]) },
  play: async ({ canvasElement }) => {
    await expect(caption(canvasElement)).toBe(
      'Merged per day, Nov 20 to today',
    );
  },
};

export const SingleBar: Story = {
  name: 'Caption with a single bar',
  args: {
    period: 'all',
    flow: flowResponse(
      flowOf({ unit: 'year', buckets: [{ start: '2026', merged: 5 }] }),
    ),
  },
  play: async ({ canvasElement }) => {
    await expect(caption(canvasElement)).toBe('Merged per year, this year');
  },
};

export const Loading: Story = {
  args: { flow: undefined },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(
      canvas.getByRole('heading', { level: 2, name: 'Health' }),
    ).toBeVisible();
    const skeleton = canvas.getByRole('status', { name: 'Loading' });
    await expect(skeleton.querySelectorAll('.fd-stat-meter')).toHaveLength(2);
    await expect(skeleton.querySelectorAll('.fd-skeleton-bar')).toHaveLength(2);
    await expect(skeleton.querySelectorAll('.fd-skeleton-card')).toHaveLength(
      1,
    );
    await expect(canvas.queryByText('Loading…')).not.toBeInTheDocument();
  },
};

export const Unreachable: Story = {
  args: { autonomy: UNREACHABLE },
  play: async ({ canvasElement }) => {
    await expect(
      within(canvasElement).getByText(
        'Database unreachable. Try again in a moment.',
      ),
    ).toBeVisible();
  },
};
