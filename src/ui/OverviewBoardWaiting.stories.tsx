import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, userEvent, within } from 'storybook/test';
import {
  blockedRow,
  blockersMerged,
  mergedBlocker,
  mergedWithOpenBlocker,
  openBlocker,
  unknownBlocker,
  waitingOnOne,
  waitingOnThree,
} from './blocker-fixtures.ts';
import { asBug, featureList, outcome } from './feature-fixtures.ts';
import { OverviewBoard } from './OverviewBoard.tsx';
import {
  overviewRouter,
  showStage,
  stageButton,
  stagePanel,
} from './overview-story.ts';

const meta = {
  title: 'OverviewBoard/Waiting',
  component: OverviewBoard,
  decorators: [overviewRouter],
  args: {
    features: featureList([waitingOnOne], null),
    filters: { period: '7d', project: undefined },
    kind: null,
    onKindChange: fn(),
    now: new Date('2026-01-07T09:13:00.000Z'),
  },
} satisfies Meta<typeof OverviewBoard>;

export default meta;

type Story = StoryObj<typeof meta>;

function cardOf(canvasElement: HTMLElement, number: number): HTMLElement {
  const title = within(canvasElement).getByText(`#${String(number)}`);
  const card = title.closest('article');
  if (card === null) throw new Error(`No card for #${String(number)}`);
  return card;
}

function badgesOf(card: HTMLElement): string[] {
  return [
    ...card.querySelectorAll<HTMLElement>(
      '.fd-issue-card-badges > span, .fd-issue-card-badges > button',
    ),
  ].map(
    (badge) =>
      badge.querySelector('[aria-hidden="true"]')?.textContent ??
      badge.textContent,
  );
}

export const CardWaitingOnOne: Story = {
  name: 'Card waiting on one issue',
  play: async ({ canvasElement }) => {
    const card = cardOf(canvasElement, 80);
    const badge = card.querySelector('.fd-waiting-badge');
    await expect(badgesOf(card)).toEqual(['Waiting on #12']);
    await expect(badge).toHaveAttribute('data-tone', 'warning');
    await expect(badge?.closest('a')).toBeNull();
    await expect(badge?.querySelector('a')).toBeNull();
    await expect(within(card).getByText('Waiting on issue 12')).toHaveClass(
      'fd-visually-hidden',
    );
  },
};

export const CardWaitingOnThree: Story = {
  name: 'Card waiting on three issues',
  parameters: { entry: '/?period=7d&stage=backlog' },
  args: {
    features: featureList(
      [asBug({ ...waitingOnThree, outcome: outcome('blocked', null) })],
      null,
    ),
  },
  play: async ({ canvasElement }) => {
    const card = cardOf(canvasElement, 81);
    await expect(badgesOf(card)).toEqual([
      'Bug',
      'Blocked',
      'Waiting on #12 +2',
    ]);
    await expect(
      within(card).getByText('Waiting on issue 12 and 2 more'),
    ).toHaveClass('fd-visually-hidden');
  },
};

export const CardWithMergedBlockers: Story = {
  name: 'Card whose blockers are all merged or closed',
  args: { features: featureList([blockersMerged], null) },
  play: async ({ canvasElement }) => {
    const card = cardOf(canvasElement, 82);
    await expect(card.querySelector('.fd-waiting-badge')).toBeNull();
    await expect(
      within(card).queryByText(/Waiting on/),
    ).not.toBeInTheDocument();
  },
};

export const MergedWithOpenBlocker: Story = {
  name: 'Merged issue with an open blocker',
  parameters: { entry: '/?period=7d&stage=merged' },
  args: { features: featureList([mergedWithOpenBlocker], null) },
  play: async ({ canvasElement }) => {
    const card = cardOf(canvasElement, 83);
    await expect(card.closest('section')).toHaveAccessibleName(/^Merged/);
    await expect(card.querySelector('.fd-waiting-badge')).toBeNull();
  },
};

export const ReadyColumnWithWaiting: Story = {
  name: 'Ready column with waiting issues',
  args: {
    features: featureList(
      [
        blockedRow(90, 'Waiting, recent', {
          stage: 'ready',
          blockedBy: [openBlocker(12)],
          lastAt: '2026-01-06T10:00:00.000Z',
        }),
        blockedRow(91, 'Free, older', {
          stage: 'ready',
          blockedBy: [mergedBlocker(9)],
          lastAt: '2026-01-03T10:00:00.000Z',
        }),
        blockedRow(92, 'Waiting, older', {
          stage: 'ready',
          blockedBy: [unknownBlocker(30)],
          lastAt: '2026-01-02T10:00:00.000Z',
        }),
        blockedRow(93, 'Free, never worked on', {
          stage: 'ready',
          blockedBy: [],
        }),
        blockedRow(94, 'Needs a spec', {
          stage: 'needs-spec',
          blockedBy: [openBlocker(12)],
          lastAt: '2026-01-06T11:00:00.000Z',
        }),
      ],
      null,
    ),
  },
  play: async ({ canvasElement }) => {
    await expect(stageButton(canvasElement, 'Ready')).toHaveAccessibleName(
      'Ready, 4 issues',
    );
    const column = stagePanel(canvasElement);
    const numbers = [...column.querySelectorAll('.fd-issue-card-number')].map(
      (number) => number.textContent,
    );
    await expect(numbers).toEqual(['#91', '#93', '#90', '#92']);
    await expect(column.querySelectorAll('.fd-waiting-badge')).toHaveLength(2);
    await expect(stageButton(canvasElement, 'Backlog')).toHaveAccessibleName(
      'Backlog, 1 issue',
    );
    const backlog = await showStage(canvasElement, 'Backlog');
    await expect(backlog.querySelectorAll('.fd-waiting-badge')).toHaveLength(1);
  },
};

export const OnePopoverAtATime: Story = {
  name: 'One Waiting on pop-up open at a time',
  args: { features: featureList([waitingOnOne, waitingOnThree], null) },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const first = within(cardOf(canvasElement, 80)).getByRole('button', {
      name: 'Waiting on issue 12',
    });
    const second = within(cardOf(canvasElement, 81)).getByRole('button', {
      name: 'Waiting on issue 12 and 2 more',
    });
    await userEvent.click(first);
    await expect(
      await canvas.findByRole('dialog', { name: 'Waiting on 1 issue' }),
    ).toBeInTheDocument();
    second.focus();
    await userEvent.keyboard('{Enter}');
    const dialog = await canvas.findByRole('dialog', {
      name: 'Waiting on 3 issues',
    });
    await expect(canvas.getAllByRole('dialog')).toEqual([dialog]);
    await expect(first).toHaveAttribute('aria-expanded', 'false');
    await expect(second).toHaveAttribute('aria-expanded', 'true');
    await expect(
      within(dialog)
        .getAllByRole('listitem')
        .map((line) => line.textContent),
    ).toEqual([
      '#12 Blocker 12Working',
      '#15 Blocker 15Working',
      '#30 · Not collected',
    ]);
  },
};

export const StageClosesThePopover: Story = {
  name: 'Pressing a stage closes the Waiting on pop-up',
  args: { features: featureList([waitingOnOne, mergedWithOpenBlocker], null) },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(
      within(cardOf(canvasElement, 80)).getByRole('button', {
        name: 'Waiting on issue 12',
      }),
    );
    await canvas.findByRole('dialog', { name: 'Waiting on 1 issue' });
    await showStage(canvasElement, 'Merged');
    await expect(canvas.queryByRole('dialog')).toBeNull();
    await showStage(canvasElement, 'Ready');
    await expect(canvas.queryByRole('dialog')).toBeNull();
    await expect(
      within(cardOf(canvasElement, 80)).getByRole('button', {
        name: 'Waiting on issue 12',
      }),
    ).toHaveAttribute('aria-expanded', 'false');
  },
};
