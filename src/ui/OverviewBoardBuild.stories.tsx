import type { Meta, StoryObj } from '@storybook/react-vite';
import { MemoryRouter } from 'react-router';
import { expect, fn, userEvent, within } from 'storybook/test';
import type { BuildIssue } from './build-api.ts';
import {
  buildingRow,
  needsSpecRow,
  queuedAnswer,
  readyBugRow,
  readyRow,
  secondReadyRow,
  waitingRow,
} from './build-fixtures.ts';
import { featureList } from './feature-fixtures.ts';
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
      number: 60,
    });
    await expect(args.buildIssue).toHaveBeenCalledWith({
      project: secondReadyRow.project,
      number: 61,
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
    for (const number of [62, 63, 64, 65]) {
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
