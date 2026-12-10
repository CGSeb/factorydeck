import type { Meta, StoryObj } from '@storybook/react-vite';
import { MemoryRouter } from 'react-router';
import { expect, fn, within } from 'storybook/test';
import type { BuildIssue } from './build-api.ts';
import { buildingRow, pausedRow, queuedAnswer } from './build-fixtures.ts';
import { featureList } from './feature-fixtures.ts';
import { OverviewBoard } from './OverviewBoard.tsx';

const meta = {
  title: 'OverviewBoard/Paused',
  component: OverviewBoard,
  decorators: [
    (Story) => (
      <MemoryRouter>
        <Story />
      </MemoryRouter>
    ),
  ],
  args: {
    features: featureList([buildingRow, pausedRow], null),
    filters: { period: '7d', project: undefined },
    kind: null,
    onKindChange: fn(),
    buildIssue: fn<BuildIssue>((key) => Promise.resolve(queuedAnswer(key))),
    onBuilt: fn(),
    now: new Date('2026-01-07T09:13:00.000Z'),
  },
} satisfies Meta<typeof OverviewBoard>;

export default meta;

type Story = StoryObj<typeof meta>;

export const WorkingCardPaused: Story = {
  name: 'Working card with a Paused badge',
  play: async ({ canvasElement }) => {
    const card = within(canvasElement).getByText('#68').closest('article');
    if (card === null) throw new Error('No card for #68');
    await expect(card.closest('section')).toHaveAccessibleName(/^Working/);
    const badge = within(card).getByRole('link', {
      name: 'Paused job of issue #68',
    });
    await expect(badge).toHaveTextContent('Paused');
    await expect(badge).toHaveAttribute('href', '/jobs/37');
    await expect(badge).toHaveAttribute('data-tone', 'warning');
  },
};
