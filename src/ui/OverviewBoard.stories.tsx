import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, userEvent, waitFor, within } from 'storybook/test';
import { boardRow } from './build-fixtures.ts';
import { featureList } from './feature-fixtures.ts';
import { OverviewBoard } from './OverviewBoard.tsx';
import {
  bugBoardFeatures,
  fullBoardFeatures,
  inReviewFeatures,
  readyStageFeatures,
} from './overview-fixtures.ts';
import {
  overviewRouter,
  rowTitles,
  stagePanel,
  stripNames,
} from './overview-story.ts';

const meta = {
  component: OverviewBoard,
  decorators: [overviewRouter],
  args: {
    features: featureList(bugBoardFeatures, null, { bugTickets: true }),
    filters: { period: '7d', project: undefined },
    kind: null,
    onKindChange: fn(),
    now: new Date('2026-01-07T09:13:00.000Z'),
  },
} satisfies Meta<typeof OverviewBoard>;

export default meta;

type Story = StoryObj<typeof meta>;

const MANY_READY = Array.from({ length: 7 }, (_, index) =>
  boardRow(100 + index, `Ready issue ${String(index + 1)}`, 'ready'),
);

function heading(canvasElement: HTMLElement): HTMLElement {
  return within(stagePanel(canvasElement)).getByRole('heading', { level: 2 });
}

function hint(canvasElement: HTMLElement): Element | null {
  return stagePanel(canvasElement).querySelector('.fd-overview-stage-hint');
}

export const BugsAndFeatures: Story = {
  parameters: { entry: '/?period=7d&stage=backlog' },
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getAllByText('Bug').length).toBeGreaterThan(0);
    await userEvent.click(canvas.getByRole('button', { name: 'Bugs 8' }));
    await expect(args.onKindChange).toHaveBeenCalledWith('bug');
  },
};

export const BugsSelected: Story = {
  args: {
    features: featureList(bugBoardFeatures, null, {
      bugTickets: true,
      kind: 'bug',
    }),
    kind: 'bug',
  },
  parameters: { entry: '/?period=7d&kind=bug&stage=merged' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(
      canvas.getByRole('button', { name: 'Bugs 8' }),
    ).toHaveAttribute('aria-pressed', 'true');
    await expect(
      canvas.getByRole('link', { name: 'All 6 merged issues' }),
    ).toHaveAttribute('href', '/features?period=7d&stage=merged&kind=bug');
  },
};

export const NoBugInPeriod: Story = {
  args: {
    features: featureList(fullBoardFeatures, null, {
      bugTickets: true,
      kind: 'bug',
    }),
    kind: 'bug',
  },
  play: async ({ canvasElement }) => {
    const panel = within(stagePanel(canvasElement));
    await expect(panel.getByText('No bug in this period.')).toBeVisible();
    await expect(panel.getByRole('group', { name: 'Kind' })).toBeVisible();
    await expect(stripNames(canvasElement)).toEqual([
      'Backlog, 0 issues',
      'Ready, 0 issues',
      'Working, 0 issues',
      'In review, 0 issues',
      'Merged, 0 issues',
    ]);
  },
};

export const WithoutBugTickets: Story = {
  args: { features: featureList(fullBoardFeatures, null), kind: 'bug' },
  parameters: { entry: '/?period=7d&stage=merged' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.queryByRole('group', { name: 'Kind' })).toBeNull();
    await expect(
      canvas.getByRole('link', { name: 'All 7 merged issues' }),
    ).toHaveAttribute('href', '/features?period=7d&stage=merged');
  },
};

function badgesOf(canvasElement: HTMLElement, name: string): string[] {
  const card = within(canvasElement)
    .getByRole('link', { name: new RegExp(name) })
    .closest('article');
  if (card === null) throw new Error(`No row ${name}`);
  return Array.from(card.querySelectorAll('[data-tone]'), (badge) =>
    (badge.textContent ?? '').trim(),
  );
}

export const InReviewScores: Story = {
  name: 'In review scores',
  args: { features: featureList(inReviewFeatures, null) },
  parameters: { entry: '/?period=7d&stage=in-review' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(
      canvas.getByText('serenity 48 · below threshold'),
    ).toHaveAttribute('data-tone', 'warning');
    await expect(canvas.getByText('round 3')).toBeVisible();
    await expect(badgesOf(canvasElement, 'Retry failed exports')).toEqual([
      'serenity 48 · below threshold',
      'round 3',
    ]);
    await expect(canvas.getByText('serenity 80')).toHaveAttribute(
      'data-tone',
      'success',
    );
    await expect(badgesOf(canvasElement, 'Webhook signatures')).toEqual([
      'serenity 80',
    ]);
    await expect(badgesOf(canvasElement, 'Bulk tag edit')).toEqual([]);
    await expect(hint(canvasElement)).toHaveTextContent(
      'Waiting for the reviewer or a new round',
    );
  },
};

export const Loading: Story = {
  args: { features: 'loading' },
  parameters: { entry: '/?period=7d&stage=merged' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.queryByText('Loading…')).not.toBeInTheDocument();
    await expect(
      canvasElement.querySelectorAll('.fd-stage-picker-shape'),
    ).toHaveLength(5);
    await expect(
      canvas.queryByRole('group', { name: 'Issues by stage' }),
    ).toBeNull();
    await expect(heading(canvasElement)).toHaveTextContent(/^Merged$/);
    await expect(hint(canvasElement)).toHaveTextContent(
      'Merged in this period',
    );
    await expect(canvas.queryByRole('group', { name: 'Kind' })).toBeNull();
    await expect(
      canvasElement.querySelectorAll('.fd-overview-stage-skeleton-row'),
    ).toHaveLength(3);
  },
};

export const FiveStages: Story = {
  name: 'Five stages in their colours, Ready by default',
  args: { features: featureList(fullBoardFeatures, null) },
  play: async ({ canvasElement }) => {
    await expect(stripNames(canvasElement)).toEqual([
      'Backlog, 2 issues',
      'Ready, 0 issues',
      'Working, 2 issues',
      'In review, 2 issues',
      'Merged, 7 issues',
    ]);
    const buttons = within(
      within(canvasElement).getByRole('group', { name: 'Issues by stage' }),
    ).getAllByRole('button');
    await expect(
      buttons.map((button) =>
        button.style.getPropertyValue('--fd-stage-picker-bg'),
      ),
    ).toEqual([
      'var(--fd-stage-backlog)',
      'var(--fd-stage-ready)',
      'var(--fd-stage-working)',
      'var(--fd-stage-review)',
      'var(--fd-stage-merged)',
    ]);
    await expect(
      buttons.map((button) => button.getAttribute('aria-pressed')),
    ).toEqual(['false', 'true', 'false', 'false', 'false']);
    await expect(heading(canvasElement)).toHaveTextContent(/^Ready$/);
    await expect(
      within(stagePanel(canvasElement)).getByText(
        'No issue in Ready in this period.',
      ),
    ).toBeVisible();
  },
};

export const AllIssuesOfAStage: Story = {
  name: 'More than five issues link to all of them',
  args: {
    features: featureList(MANY_READY, null, { bugTickets: true }),
    filters: { period: '30d', project: 'demo' },
    kind: 'feature',
    milestone: '2.1',
  },
  play: async ({ canvasElement }) => {
    const panel = stagePanel(canvasElement);
    await expect(within(panel).getAllByRole('article')).toHaveLength(5);
    await expect(
      within(panel).getByRole('link', { name: 'All 7 ready issues' }),
    ).toHaveAttribute(
      'href',
      '/features?period=30d&project=demo&stage=ready&kind=feature&milestone=2.1',
    );
  },
};

export const BacklogHint: Story = {
  name: 'Backlog mixing the three stages, with its hint',
  args: { features: featureList(readyStageFeatures, null) },
  parameters: { entry: '/?period=7d&stage=backlog' },
  play: async ({ canvasElement }) => {
    const panel = stagePanel(canvasElement);
    await expect(hint(canvasElement)).toHaveTextContent(
      'Not ready for the factory yet',
    );
    await expect(rowTitles(panel)).toEqual([
      '#92 Team roles',
      '#91 Rate limit page',
      '#90 Webhook retries',
    ]);
    await expect(within(panel).getByText('Needs spec')).toBeVisible();
    await expect(within(panel).getByText('Blocked')).toBeVisible();
    await expect(within(panel).getByText('Open')).toBeVisible();
    await expect(within(panel).getAllByText('No session yet')).toHaveLength(1);
    await expect(within(panel).getByText(/^2 sessions ·/)).toBeVisible();
  },
};

export const ReadyOnlyStageReady: Story = {
  name: 'Ready shows no stage badge',
  args: { features: featureList(readyStageFeatures, null) },
  play: async ({ canvasElement }) => {
    const panel = stagePanel(canvasElement);
    await expect(hint(canvasElement)).toHaveTextContent(
      'The factory can take these now',
    );
    await expect(
      within(panel).queryByText(/^(Needs spec|Blocked|Open)$/),
    ).toBeNull();
    await expect(within(panel).getAllByText('No session yet')).toHaveLength(1);
  },
};

export const EmptyBoard: Story = {
  name: 'Empty board',
  args: { features: featureList([], null) },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(
      canvas.getByText('No issue to show in this period.'),
    ).toBeVisible();
    await expect(canvas.queryByRole('article')).toBeNull();
    await waitFor(() =>
      expect(stripNames(canvasElement)).toContain('Ready, 0 issues'),
    );
  },
};
