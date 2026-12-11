import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, within } from 'storybook/test';
import { ORCHESTRATION_COLOR } from '../design/palette.ts';
import { ROLE_SEGMENTS, countsOf } from './chart-fixtures.ts';
import { SummarySplit, SummaryTiles } from './IssueSummaryFigures.tsx';

const TOTAL = { counts: countsOf(10_000_000), costUsd: 25 };

const meta = {
  title: 'Components/IssueSummaryFigures',
  component: SummaryTiles,
  args: {
    total: TOTAL,
    serenity: { score: 88, threshold: 80 },
    rounds: 2,
  },
  decorators: [
    (Story) => (
      <div style={{ maxWidth: 296, fontSize: 'var(--fd-text-md)' }}>
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof SummaryTiles>;

export default meta;

type Story = StoryObj<typeof meta>;

function tiles(canvasElement: HTMLElement): HTMLElement[] {
  return [...canvasElement.querySelectorAll<HTMLElement>('.fd-summary-tile')];
}

export const AboveThreshold: Story = {
  name: 'Tiles above the threshold',
  play: async ({ canvasElement }) => {
    const [tokens, serenity, rounds] = tiles(canvasElement);
    await expect(tokens).toHaveTextContent(/^Tokens10\.0M/);
    await expect(
      within(tokens ?? canvasElement).getAllByRole('tooltip', {
        hidden: true,
      })[0]?.dataset['side'],
    ).toBe('below');
    await expect(serenity).toHaveAttribute('data-tone', 'success');
    await expect(serenity).toHaveTextContent(/^Serenity88$/);
    await expect(rounds).toHaveTextContent(/^Rounds2$/);
  },
};

export const BelowThreshold: Story = {
  name: 'Tiles below the threshold, with a score path',
  args: { serenity: { score: 64, threshold: 80, firstScore: 52 }, rounds: 3 },
  play: async ({ canvasElement }) => {
    const serenity = tiles(canvasElement)[1];
    await expect(serenity).toHaveAttribute('data-tone', 'warning');
    await expect(serenity).toHaveTextContent(
      /^Serenity64below thresholdfrom 52$/,
    );
  },
};

export const WithoutReport: Story = {
  name: 'Tiles without a report',
  args: { serenity: null, rounds: null },
  play: async ({ canvasElement }) => {
    const [, serenity, rounds] = tiles(canvasElement);
    await expect(serenity).toHaveTextContent(/^Serenity—$/);
    await expect(serenity).not.toHaveAttribute('data-tone');
    await expect(rounds).toHaveTextContent(/^Rounds—$/);
  },
};

export const SplitWithShare: Story = {
  name: 'Split by role with the orchestration share',
  render: () => (
    <SummarySplit
      roles={[...ROLE_SEGMENTS].reverse()}
      orchestration={{
        counts: countsOf(1_200_000),
        costUsd: 3,
        color: ORCHESTRATION_COLOR,
      }}
      total={TOTAL}
    />
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText('Split by role')).toBeVisible();
    await expect(
      canvas.getByRole('group', { name: 'Tokens by role' }),
    ).toBeInTheDocument();
    const items = [
      ...canvasElement.querySelectorAll('.fd-summary-legend-item'),
    ];
    await expect(
      items.map((item) => item.firstElementChild?.textContent),
    ).toEqual([
      'builder',
      'reviewer',
      'shipper',
      'spec checker',
      'Orchestration share',
    ]);
    await expect(items.at(-1)?.lastElementChild).toHaveTextContent(
      /^1\.2M.* · 12%$/,
    );
  },
};

export const SplitWithoutCalls: Story = {
  name: 'Split by role without calls',
  render: () => <SummarySplit roles={[]} orchestration={null} total={TOTAL} />,
  play: async ({ canvasElement }) => {
    await expect(
      within(canvasElement).getByRole('group', { name: 'Tokens by role' }),
    ).toHaveTextContent(/^—$/);
    await expect(canvasElement.querySelector('ul')).toBeNull();
  },
};
