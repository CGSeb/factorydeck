import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, within } from 'storybook/test';
import { countsOf } from './chart-fixtures.ts';
import { IssueSummary } from './IssueSummary.tsx';

const meta = {
  title: 'Components/IssueSummary/Blockers',
  component: IssueSummary,
  decorators: [
    (Story) => (
      <div style={{ maxWidth: 360, fontSize: 'var(--fd-text-md)' }}>
        <Story />
      </div>
    ),
  ],
  args: {
    total: { counts: countsOf(1_000_000), costUsd: 2 },
    orchestration: null,
    roles: [],
    serenity: null,
    rounds: null,
    pullRequest: {
      number: 57,
      url: 'https://git.example.com/demo/pull/57',
      state: 'open',
      draft: false,
    },
    checks: 'passing',
    labels: ['spec', 'agent:ready'],
    reworked: false,
  },
} satisfies Meta<typeof IssueSummary>;

export default meta;

type Story = StoryObj<typeof meta>;

function termsOf(canvasElement: HTMLElement): (string | null)[] {
  return [...canvasElement.querySelectorAll('.fd-summary-list dt')].map(
    (term) => term.textContent,
  );
}

export const WithBlockers: Story = {
  name: 'With open, merged and unknown blockers',
  args: {
    blockedBy: [
      {
        reference: '12',
        title: 'Collect the blockers',
        stage: 'working',
        href: '/features/12?project=%2Fwork%2Fapp&period=7d',
        done: false,
      },
      {
        reference: '14',
        title: 'Show the assignees',
        stage: 'merged',
        href: '/features/14?project=%2Fwork%2Fapp&period=7d',
        done: true,
      },
      {
        reference: '15',
        title: 'Drop the old export',
        stage: 'closed',
        href: '/features/15?project=%2Fwork%2Fapp&period=7d',
        done: true,
      },
      { reference: '30', title: null },
    ],
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(termsOf(canvasElement)).toEqual([
      'Pull request',
      'Checks',
      'Labels',
      'Blocked by',
      'Reworked',
    ]);
    const items = [
      ...(canvas
        .getByText('Blocked by')
        .nextElementSibling?.querySelectorAll('li') ?? []),
    ];
    await expect(items.map((item) => item.textContent)).toEqual([
      '#12 Collect the blockers · Working',
      '#14 Show the assignees · Merged',
      '#15 Drop the old export · Closed without merge',
      '#30',
    ]);
    await expect(
      canvas.getByRole('link', { name: '#12 Collect the blockers' }),
    ).toHaveAttribute('href', '/features/12?project=%2Fwork%2Fapp&period=7d');
    await expect(items.map((item) => item.hasAttribute('data-muted'))).toEqual([
      false,
      true,
      true,
      false,
    ]);
    await expect(items[3]?.querySelector('a')).toBeNull();
  },
};

export const WithoutBlocker: Story = {
  name: 'Without blocker',
  args: { blockedBy: [] },
  play: async ({ canvasElement }) => {
    await expect(
      within(canvasElement).getByText('Blocked by').nextElementSibling,
    ).toHaveTextContent(/^None$/);
  },
};

export const BlockersNotCollected: Story = {
  name: 'Blockers of an issue not collected',
  args: { blockedBy: null },
  play: async ({ canvasElement }) => {
    await expect(termsOf(canvasElement)).not.toContain('Blocked by');
  },
};
