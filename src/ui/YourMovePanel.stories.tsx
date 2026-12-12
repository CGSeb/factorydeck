import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, within } from 'storybook/test';
import type { WaitingIssue } from '../stats/types.ts';
import { APP, LIB } from './feature-fixtures.ts';
import {
  WAITING_NOW,
  manyWaiting,
  noWaiting,
  someWaiting,
  waitingResponse,
} from './waiting-fixtures.ts';
import { YourMovePanel } from './YourMovePanel.tsx';

const ALL = { period: '7d', project: undefined } as const;

const meta = {
  component: YourMovePanel,
  args: {
    response: waitingResponse(someWaiting),
    filters: ALL,
    now: WAITING_NOW,
  },
} satisfies Meta<typeof YourMovePanel>;

export default meta;

type Story = StoryObj<typeof meta>;

function cardOf(canvasElement: HTMLElement, name: string): HTMLElement {
  const card = within(canvasElement).getByRole('link', { name }).closest('li');
  if (card === null) throw new Error(`No card ${name}`);
  return card;
}

function reasonLine(card: HTMLElement): string | null {
  return card.querySelector('.fd-your-move-reasons')?.textContent ?? null;
}

function linkNames(card: HTMLElement): string[] {
  return within(card)
    .getAllByRole('link')
    .slice(1)
    .map((link) => link.textContent);
}

function issueAt(index: number): WaitingIssue {
  const issue = someWaiting.issues[index];
  if (issue === undefined) throw new Error('No waiting issue');
  return issue;
}

export const EachReason: Story = {
  name: 'Each reason',
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(
      canvas.getByRole('heading', { level: 2, name: 'Your move · 5' }),
    ).toBeVisible();
    const list = canvas.getByRole('list', {
      name: 'Issues waiting for a person',
    });
    await expect(within(list).getAllByRole('listitem')).toHaveLength(5);
    const below = cardOf(canvasElement, '#58 Retry failed exports');
    await expect(reasonLine(below)).toBe('Below threshold (48) · 1 d 4 h');
    await expect(below).toHaveTextContent('Example App');
    await expect(linkNames(below)).toEqual(['Review']);
    await expect(
      within(below).getByRole('link', { name: 'Review' }),
    ).toHaveAttribute(
      'href',
      `/features/58?project=${encodeURIComponent(APP)}&period=7d#pull-request`,
    );
    await expect(
      reasonLine(cardOf(canvasElement, '#66 Webhook signatures')),
    ).toBe('Gates failed · 30 min');
    const asking = cardOf(canvasElement, '#69 Bulk tag edit');
    await expect(reasonLine(asking)).toBe('Spec question · —');
    await expect(linkNames(asking)).toEqual(['Answer']);
    await expect(
      canvas.getByRole('link', { name: '#58 Retry failed exports' }),
    ).toHaveAttribute(
      'href',
      `/features/58?project=${encodeURIComponent(APP)}&period=7d`,
    );
  },
};

export const SeveralReasons: Story = {
  name: 'Several reasons',
  args: {
    response: waitingResponse({
      ...someWaiting,
      issues: [
        issueAt(1),
        {
          ...issueAt(0),
          reasons: ['spec-question', 'below-threshold', 'gates-failed'],
        },
      ],
    }),
  },
  play: async ({ canvasElement }) => {
    const blocked = cardOf(canvasElement, '#63 Audit log filters');
    await expect(reasonLine(blocked)).toBe(
      'Blocked · Spec question · 3 h 05 min',
    );
    await expect(linkNames(blocked)).toEqual(['Answer']);
    await expect(
      within(blocked).getByRole('link', { name: 'Answer' }),
    ).toHaveAttribute(
      'href',
      `/features/63?project=${encodeURIComponent(LIB)}&period=7d#questions`,
    );
    await expect(blocked).not.toHaveTextContent('remove the label to resume');
    const three = cardOf(canvasElement, '#58 Retry failed exports');
    await expect(reasonLine(three)).toBe(
      'Spec question · Below threshold (48) · Gates failed · 1 d 4 h',
    );
    await expect(linkNames(three)).toEqual(['Answer', 'Review']);
  },
};

export const Blocked: Story = {
  args: { response: waitingResponse({ ...someWaiting, issues: [issueAt(3)] }) },
  play: async ({ canvasElement }) => {
    const card = cardOf(canvasElement, '#71 Rate limit per token');
    await expect(reasonLine(card)).toBe('Blocked');
    await expect(card.querySelector('.fd-your-move-meta')?.textContent).toBe(
      'example-lib · remove the label to resume',
    );
    await expect(linkNames(card)).toEqual([]);
  },
};

export const BlockedOneProject: Story = {
  name: 'Blocked in one project',
  args: {
    filters: { period: '7d', project: LIB },
    response: waitingResponse({ ...someWaiting, issues: [issueAt(3)] }),
  },
  play: async ({ canvasElement }) => {
    const card = cardOf(canvasElement, '#71 Rate limit per token');
    await expect(card.querySelector('.fd-your-move-meta')?.textContent).toBe(
      'remove the label to resume',
    );
  },
};

export const OneProject: Story = {
  args: {
    filters: { period: '7d', project: APP },
    response: waitingResponse({
      ...someWaiting,
      issues: someWaiting.issues.filter((issue) => issue.project === APP),
    }),
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.queryByText('Example App')).not.toBeInTheDocument();
    await expect(
      canvas.getByRole('heading', { name: 'Your move · 3' }),
    ).toBeVisible();
  },
};

export const ElevenIssues: Story = {
  name: '11 issues with Show more',
  args: {
    response: waitingResponse({
      ...manyWaiting,
      issues: manyWaiting.issues.slice(0, 11),
    }),
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(
      canvas.getByRole('heading', { name: 'Your move · 11' }),
    ).toBeVisible();
    const list = canvas.getByRole('list', {
      name: 'Issues waiting for a person',
    });
    await expect(within(list).getAllByRole('listitem')).toHaveLength(10);
    await expect(canvas.getByText('10 of 11')).toBeVisible();
    await userEvent.click(canvas.getByRole('button', { name: 'Show more' }));
    await expect(within(list).getAllByRole('listitem')).toHaveLength(11);
    await expect(
      canvas.queryByRole('button', { name: 'Show more' }),
    ).not.toBeInTheDocument();
  },
};

export const NobodyWaiting: Story = {
  name: 'Nobody waiting',
  args: { response: waitingResponse(noWaiting) },
  decorators: [
    (Story) => (
      <>
        <Story />
        <p>The Health panel takes the whole row.</p>
      </>
    ),
  ],
  play: async ({ canvasElement }) => {
    await expect(canvasElement.querySelector('section')).toBeNull();
  },
};

export const Loading: Story = {
  args: { response: undefined },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(
      canvas.getByRole('heading', { level: 2, name: 'Your move' }),
    ).toBeVisible();
    const skeleton = canvas.getByRole('status', { name: 'Loading' });
    await expect(skeleton.querySelectorAll('.fd-skeleton-card')).toHaveLength(
      3,
    );
  },
};

export const Unreachable: Story = {
  args: { response: { status: 'unreachable', refreshSeconds: 3600 } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(
      canvas.getByRole('heading', { level: 2, name: 'Your move' }),
    ).toBeVisible();
    await expect(
      canvas.getByText('Database unreachable. Try again in a moment.'),
    ).toBeVisible();
  },
};
