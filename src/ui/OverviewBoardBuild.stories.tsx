import type { Meta, StoryObj } from '@storybook/react-vite';
import { MemoryRouter } from 'react-router';
import { expect, fn, userEvent, waitFor, within } from 'storybook/test';
import { type BuildIssue, issueBuilder } from './build-api.ts';
import { blockerAt } from './blocker-fixtures.ts';
import {
  boardRow,
  buildingRow,
  fixingBugRow,
  needsSpecRow,
  pausedRow,
  queuedAnswer,
  queuedWaitingRow,
  readyBugRow,
  readyRow,
  secondReadyRow,
  sentBody,
  waitingRow,
} from './build-fixtures.ts';
import { featureList } from './feature-fixtures.ts';
import { job } from './jobs-fixtures.ts';
import { OverviewBoard } from './OverviewBoard.tsx';

const meta = {
  title: 'OverviewBoard/Build',
  component: OverviewBoard,
  decorators: [
    (Story) => (
      <MemoryRouter>
        <Story />
      </MemoryRouter>
    ),
  ],
  args: {
    features: featureList(
      [
        readyRow,
        secondReadyRow,
        needsSpecRow,
        readyBugRow,
        waitingRow,
        buildingRow,
        fixingBugRow,
        pausedRow,
      ],
      null,
    ),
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

function cardOf(canvasElement: HTMLElement, number: number): HTMLElement {
  const title = within(canvasElement).getByText(`#${String(number)}`);
  const card = title.closest('article');
  if (card === null) throw new Error(`No card for #${String(number)}`);
  return card;
}

export const ReadyCards: Story = {
  name: 'Build on Ready cards',
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    const ready = cardOf(canvasElement, 60);
    const button = within(ready).getByRole('button', {
      name: 'Build issue #60',
    });
    await expect(button.closest('a')).toBeNull();
    await expect(button.closest('.fd-issue-card-badges')).not.toBeNull();
    await userEvent.click(button);
    await userEvent.click(
      canvas.getByRole('button', { name: 'Build issue #61' }),
    );
    await expect(args.buildIssue).toHaveBeenCalledWith({
      project: readyRow.project,
      reference: '60',
    });
    await expect(args.buildIssue).toHaveBeenCalledWith({
      project: secondReadyRow.project,
      reference: '61',
    });
    await expect(
      await canvas.findByRole('link', { name: 'Queued job of issue #60' }),
    ).toHaveAttribute('href', '/jobs/160');
    await expect(
      await canvas.findByRole('link', { name: 'Queued job of issue #61' }),
    ).toHaveAttribute('href', '/jobs/161');
    await expect(args.onBuilt).toHaveBeenCalledTimes(2);
  },
};

export const CardsWithoutButton: Story = {
  name: 'Cards without a Build button',
  play: async ({ canvasElement }) => {
    for (const number of [62, 65]) {
      await expect(
        within(cardOf(canvasElement, number)).queryByRole('button'),
      ).toBeNull();
    }
  },
};

export const WorkingCardBuilding: Story = {
  name: 'Working card with a Building badge',
  play: async ({ canvasElement }) => {
    const card = cardOf(canvasElement, 65);
    await expect(card.closest('section')).toHaveAccessibleName(/^Working/);
    const badge = within(card).getByRole('link', {
      name: 'Building job of issue #65',
    });
    await expect(badge).toHaveAttribute('href', '/jobs/32');
    await expect(badge).toHaveAttribute('data-tone', 'info');
    await expect(badge.closest('.fd-issue-card-badges')).not.toBeNull();
  },
};

export const WorkingCardPaused: Story = {
  name: 'Working card with a Paused badge',
  play: async ({ canvasElement }) => {
    const badge = within(cardOf(canvasElement, 68)).getByRole('link', {
      name: 'Paused job of issue #68',
    });
    await expect(badge).toHaveTextContent('Paused');
    await expect(badge).toHaveAttribute('href', '/jobs/37');
    await expect(badge).toHaveAttribute('data-tone', 'warning');
  },
};

export const RefusedOnCard: Story = {
  name: 'Refusal on a card',
  args: {
    buildIssue: fn<BuildIssue>(() =>
      Promise.resolve({
        status: 'refused',
        message: 'Database unreachable. Try again in a moment.',
      }),
    ),
  },
  play: async ({ canvasElement }) => {
    const card = cardOf(canvasElement, 60);
    await userEvent.click(
      within(card).getByRole('button', { name: 'Build issue #60' }),
    );
    const alert = await within(card).findByRole('alert');
    await expect(alert).toHaveTextContent(
      'Database unreachable. Try again in a moment.',
    );
    const badges = card.querySelector('.fd-issue-card-badges');
    if (badges === null) throw new Error('No badges');
    await expect(
      alert.compareDocumentPosition(badges) & Node.DOCUMENT_POSITION_PRECEDING,
    ).toBeTruthy();
  },
};

const postJobs = fn<typeof fetch>(() =>
  Promise.resolve(
    new Response(
      JSON.stringify(
        job(163, {
          project: readyBugRow.project,
          issue: { number: 63, reference: '63', title: 'Lost filter' },
          kind: 'fix',
          issueKind: 'bug',
        }),
      ),
      { status: 201 },
    ),
  ),
);

export const FixOnReadyBugCard: Story = {
  name: 'Fix on a Ready bug card',
  args: { buildIssue: fn<BuildIssue>(issueBuilder(postJobs)) },
  beforeEach: () => {
    postJobs.mockClear();
  },
  play: async ({ canvasElement }) => {
    const card = cardOf(canvasElement, 63);
    await expect(card.closest('section')).toHaveAccessibleName(/^Ready/);
    await expect(
      within(card).queryByRole('button', { name: /^Build/ }),
    ).toBeNull();
    await userEvent.click(
      within(card).getByRole('button', { name: 'Fix bug #63' }),
    );
    await waitFor(() => expect(postJobs).toHaveBeenCalledTimes(1));
    const [url, init] = postJobs.mock.calls[0] ?? [];
    await expect(url).toBe('/api/jobs');
    await expect(init?.method).toBe('POST');
    await expect(sentBody(init)).toEqual({
      project: readyBugRow.project,
      issue: '63',
    });
    await expect(
      await within(card).findByRole('link', {
        name: 'Queued job of issue #63',
      }),
    ).toHaveAttribute('href', '/jobs/163');
  },
};

export const WorkingBugCardFixing: Story = {
  name: 'Working bug card with a Fixing badge',
  play: async ({ canvasElement }) => {
    const badge = within(cardOf(canvasElement, 66)).getByRole('link', {
      name: 'Fixing job of issue #66',
    });
    await expect(badge).toHaveAttribute('href', '/jobs/34');
    await expect(badge).toHaveAttribute('data-tone', 'info');
  },
};

function waitingBadgeOf(card: HTMLElement): string | null | undefined {
  return card.querySelector('.fd-waiting-badge [aria-hidden="true"]')
    ?.textContent;
}

export const WaitingReadyCard: Story = {
  name: 'Build on a waiting Ready card',
  play: async ({ canvasElement, args }) => {
    const card = cardOf(canvasElement, 64);
    await expect(card.closest('section')).toHaveAccessibleName(/^Ready/);
    await expect(waitingBadgeOf(card)).toBe('Waiting on #12 +1');
    const button = within(card).getByRole('button', {
      name: 'Build issue #64',
    });
    await expect(button).toHaveAttribute(
      'title',
      'Starts once #12 +1 is merged or closed',
    );
    await expect(button).toHaveAccessibleDescription(
      'Starts once #12 +1 is merged or closed',
    );
    await expect(
      within(cardOf(canvasElement, 60))
        .getByRole('button', { name: 'Build issue #60' })
        .hasAttribute('title'),
    ).toBe(false);
    await userEvent.click(button);
    await expect(args.buildIssue).toHaveBeenCalledWith({
      project: waitingRow.project,
      reference: '64',
    });
    await expect(
      await within(card).findByRole('link', {
        name: 'Queued job of issue #64',
      }),
    ).toHaveAttribute('href', '/jobs/164');
    await expect(waitingBadgeOf(card)).toBe('Waiting on #12 +1');
  },
};

const blockedByReady = {
  ...boardRow(68, 'Sum by day', 'ready'),
  blockedBy: [blockerAt(60, 'ready', { title: 'Export the board' })],
};

export const BuildBlockerFromPopover: Story = {
  name: 'Build a blocker from the Waiting on pop-up',
  args: { features: featureList([readyRow, blockedByReady], null) },
  play: async ({ canvasElement, args }) => {
    const waitingCard = cardOf(canvasElement, 68);
    await userEvent.click(
      within(waitingCard).getByRole('button', { name: 'Waiting on issue 60' }),
    );
    const dialog = await within(waitingCard).findByRole('dialog', {
      name: 'Waiting on 1 issue',
    });
    await expect(
      within(dialog).getByRole('link', { name: '#60 Export the board' }),
    ).toHaveAttribute(
      'href',
      `/features/60?project=${encodeURIComponent(readyRow.project)}&period=7d`,
    );
    await userEvent.click(
      within(dialog).getByRole('button', { name: 'Build issue #60' }),
    );
    await expect(args.buildIssue).toHaveBeenCalledWith({
      project: readyRow.project,
      reference: '60',
    });
    await expect(
      await within(dialog).findByRole('link', {
        name: 'Queued job of issue #60',
      }),
    ).toHaveAttribute('href', '/jobs/160');
    const queued = within(canvasElement)
      .getAllByRole('link', { name: 'Queued job of issue #60' })
      .filter((link) => !dialog.contains(link));
    await expect(queued).toHaveLength(1);
    await expect(queued[0]?.closest('article')).not.toBe(waitingCard);
    await expect(queued[0]).toHaveAttribute('href', '/jobs/160');
    await expect(within(waitingCard).getByRole('dialog')).toBe(dialog);
  },
};

export const QueuedWaitingCard: Story = {
  name: 'Queued waiting Ready card',
  args: { features: featureList([queuedWaitingRow], null) },
  play: async ({ canvasElement }) => {
    const card = cardOf(canvasElement, 67);
    await expect(
      within(card).queryByRole('button', { name: /^(Build|Fix)/ }),
    ).toBeNull();
    await expect(
      within(card).getByRole('link', { name: 'Queued job of issue #67' }),
    ).toHaveAttribute('href', '/jobs/31');
    await expect(waitingBadgeOf(card)).toBe('Waiting on #12 +1');
  },
};
