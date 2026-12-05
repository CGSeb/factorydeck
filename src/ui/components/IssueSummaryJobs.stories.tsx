import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, within } from 'storybook/test';
import { countsOf } from './chart-fixtures.ts';
import { IssueSummary } from './IssueSummary.tsx';

const meta = {
  title: 'Components/IssueSummary/Jobs',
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
    pullRequest: null,
    checks: null,
    labels: null,
    reworked: false,
    blockedBy: [],
  },
} satisfies Meta<typeof IssueSummary>;

export default meta;

type Story = StoryObj<typeof meta>;

function termsOf(canvasElement: HTMLElement): (string | null)[] {
  return [...canvasElement.querySelectorAll('.fd-summary-list dt')].map(
    (term) => term.textContent,
  );
}

export const WithJobs: Story = {
  name: 'With running and ended jobs',
  args: {
    jobs: [
      {
        id: 9,
        href: '/jobs/9',
        action: 'Changes on #41',
        badge: { label: 'Cancelling…', tone: 'warning' },
        time: {
          at: '2026-12-01T11:58:00.000Z',
          text: '2 min ago',
          title: '1 Dec 2026, 11:58',
        },
      },
      {
        id: 8,
        href: '/jobs/8',
        action: 'Build',
        badge: { label: 'Failed', tone: 'danger' },
        time: {
          at: '2026-11-28T10:00:00.000Z',
          text: '28 Nov, 10:00',
          title: '28 Nov 2026, 10:00',
        },
      },
    ],
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(termsOf(canvasElement)).toEqual([
      'Blocked by',
      'Jobs',
      'Reworked',
    ]);
    const first = canvas.getByRole('link', {
      name: 'Changes on #41 · Cancelling… · 2 min ago',
    });
    await expect(first).toHaveAttribute('href', '/jobs/9');
    await expect(within(first).getByText('Cancelling…')).toHaveAttribute(
      'data-tone',
      'warning',
    );
    await expect(first.querySelector('time')).toHaveAttribute(
      'title',
      '1 Dec 2026, 11:58',
    );
    await expect(
      canvas.getByRole('link', { name: 'Build · Failed · 28 Nov, 10:00' }),
    ).toHaveAttribute('href', '/jobs/8');
  },
};

export const WithoutJob: Story = {
  name: 'Without job',
  args: { jobs: [] },
  play: async ({ canvasElement }) => {
    const term = within(canvasElement).getByText('Jobs', { selector: 'dt' });
    await expect(term.nextElementSibling).toHaveTextContent(/^None$/);
  },
};

export const JobsLeftOut: Story = {
  name: 'Jobs line left out',
  args: { jobs: null, blockedBy: null },
  play: async ({ canvasElement }) => {
    await expect(termsOf(canvasElement)).toEqual(['Reworked']);
  },
};
