import type { Meta, StoryObj } from '@storybook/react-vite';
import { MemoryRouter } from 'react-router';
import { expect, fn, waitFor, within } from 'storybook/test';
import { UNREACHABLE_MESSAGE } from './overview-api.ts';
import {
  TEAM_NOW,
  aloneManager,
  pendingTeam,
  someTeam,
  teamLoaderOf,
  teamResponse,
  teamSequence,
} from './team-fixtures.ts';
import { REFUSED_MESSAGE } from './team-view.ts';
import { nextTask } from './story-gate.ts';
import { TeamPage } from './TeamPage.tsx';

const meta = {
  component: TeamPage,
  args: { now: TEAM_NOW, loadTeam: teamLoaderOf(teamResponse(someTeam)) },
  decorators: [
    (Story) => (
      <MemoryRouter initialEntries={['/team']}>
        <Story />
      </MemoryRouter>
    ),
  ],
} satisfies Meta<typeof TeamPage>;

export default meta;

type Story = StoryObj<typeof meta>;

function rowTexts(canvasElement: HTMLElement): string[][] {
  return [...canvasElement.querySelectorAll('[role="region"] tbody tr')].map(
    (row) => [...row.children].map((cell) => cell.textContent),
  );
}

export const Loading: Story = {
  args: { loadTeam: pendingTeam() },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(
      canvas.getByRole('heading', { level: 1, name: 'Team' }),
    ).toBeVisible();
    await expect(canvas.getByRole('status', { name: 'Loading' })).toBeVisible();
    await expect(
      canvasElement.querySelector('.fd-page-summary .fd-skeleton-text'),
    ).not.toBeNull();
    await expect(
      canvasElement.querySelectorAll('.fd-skeleton-table-row'),
    ).toHaveLength(3);
    await expect(
      [
        ...canvasElement.querySelectorAll('.fd-skeleton-table-box thead th'),
      ].map((cell) => cell.textContent),
    ).toEqual([
      'Name',
      'Email',
      'Role',
      'Status',
      'Last sign-in',
      'CLI',
      'Actions',
    ]);
    await expect(canvas.queryByRole('button', { name: 'Invite' })).toBeNull();
    await expect(canvas.queryByRole('table')).toBeNull();
  },
};

export const OneManagerAlone: Story = {
  args: { loadTeam: teamLoaderOf(teamResponse(aloneManager)) },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findByRole('table', { name: 'Team' });
    await expect(canvas.getByText('1 account · 1 manager')).toBeVisible();
    await expect(rowTexts(canvasElement)).toEqual([
      ['AAdaYou', 'ada@example.test', 'Manager', 'Active', 'just now', '1'],
    ]);
    await expect(
      canvasElement
        .querySelector('.fd-team-avatar')
        ?.getAttribute('aria-hidden'),
    ).toBe('true');
    await expect(canvas.queryByRole('button', { name: /^Actions/ })).toBeNull();
  },
};

export const TeamWithDeactivatedAccounts: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findByRole('table', { name: 'Team' });
    await expect(canvas.getByText('5 accounts · 2 managers')).toBeVisible();
    await expect(
      within(canvas.getByRole('table'))
        .getAllByRole('columnheader')
        .map((cell) => cell.textContent),
    ).toEqual(['Name', 'Email', 'Role', 'Status', 'Last sign-in', 'CLI']);
    await expect(rowTexts(canvasElement).map((row) => row.slice(2))).toEqual([
      ['Manager', 'Active', 'just now', '1'],
      ['Dev', 'Active', '3 min ago', '2'],
      ['Manager', 'Active', '5 d ago', '—'],
      ['Dev', 'Active', 'Never', '—'],
      ['Dev', 'Deactivated', '2 h ago', '—'],
    ]);
    await expect(canvas.getAllByText('You')).toHaveLength(1);
    const deactivated = canvasElement.querySelectorAll('tr[data-deactivated]');
    await expect(deactivated).toHaveLength(1);
    await expect(deactivated[0]?.textContent).toContain('Eve');
    const avatars = [
      ...canvasElement.querySelectorAll<HTMLElement>('.fd-team-avatar'),
    ];
    await expect(avatars).toHaveLength(5);
    await expect(avatars.every(({ textContent }) => textContent !== '')).toBe(
      true,
    );
    const badges = [
      ...canvasElement.querySelectorAll<HTMLElement>('.fd-team-badge'),
    ].map(({ textContent, style }) => [textContent, style.background]);
    await expect(badges[0]).toEqual(['Manager', 'var(--fd-accent-soft)']);
    await expect(badges.at(-1)).toEqual(['Dev', 'var(--fd-neutral-bg)']);
    const statuses = [
      ...canvasElement.querySelectorAll<HTMLElement>('.fd-team-status'),
    ];
    await expect(statuses.map(({ textContent }) => textContent)).toEqual([
      'Active',
      'Active',
      'Active',
      'Active',
      'Deactivated',
    ]);
    await expect(
      statuses.map((status) => status.hasAttribute('data-active')),
    ).toEqual([true, true, true, true, false]);
    const minutes = canvas.getByText('3 min ago');
    await expect(minutes.getAttribute('title')).toMatch(/^\d{1,2} \w{3}, /);
  },
};

export const DevRefused: Story = {
  args: {
    loadTeam: teamLoaderOf({ status: 'refused', refreshSeconds: 3600 }),
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findByText(REFUSED_MESSAGE);
    await expect(canvas.queryByRole('table')).toBeNull();
    await expect(canvasElement.querySelector('.fd-page-summary')).toBeNull();
  },
};

export const DatabaseUnreachable: Story = {
  args: {
    loadTeam: teamLoaderOf({ status: 'unreachable', refreshSeconds: 3600 }),
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findByText(UNREACHABLE_MESSAGE);
    await expect(canvas.queryByRole('table')).toBeNull();
  },
};

export const RefusedAfterTheTable: Story = {
  name: 'Made dev meanwhile: the refusal replaces the table',
  args: {
    loadTeam: teamSequence([
      { ...teamResponse(aloneManager), refreshSeconds: 0 },
      { status: 'refused', refreshSeconds: 3600 },
    ]),
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await waitFor(() =>
      expect(canvas.getByText(REFUSED_MESSAGE)).toBeVisible(),
    );
    await expect(canvas.queryByRole('table')).toBeNull();
  },
};

export const KeepsTheTableOnAFailedRefresh: Story = {
  name: 'A failed refresh keeps the last table',
  args: {
    loadTeam: fn(
      (() => {
        let call = 0;
        return () => {
          call += 1;
          return Promise.resolve(
            call === 1
              ? { ...teamResponse(aloneManager), refreshSeconds: 0 }
              : undefined,
          );
        };
      })(),
    ),
  },
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    await canvas.findByRole('table', { name: 'Team' });
    await waitFor(() => expect(args.loadTeam).toHaveBeenCalledTimes(2));
    await nextTask();
    await expect(canvas.getByRole('table', { name: 'Team' })).toBeVisible();
    await expect(canvas.getByText('1 account · 1 manager')).toBeVisible();
  },
};
