import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, within } from 'storybook/test';
import { waitingOnOne, waitingOnThree } from './blocker-fixtures.ts';
import { IssueRowBadges } from './IssueRowBadges.tsx';

const meta = {
  title: 'IssueRowBadges',
  component: IssueRowBadges,
  args: { row: { ...waitingOnOne, kind: 'bug', blockedBy: [] } },
} satisfies Meta<typeof IssueRowBadges>;

export default meta;

type Story = StoryObj<typeof meta>;

export const BugNotWaiting: Story = {
  name: 'Bug not waiting',
  play: async ({ canvasElement }) => {
    await expect(
      canvasElement.querySelector('.fd-bug-badge'),
    ).toHaveTextContent('Bug');
    await expect(canvasElement.querySelector('.fd-waiting-badge')).toBeNull();
  },
};

export const Waiting: Story = {
  name: 'Waiting on one issue',
  args: { row: waitingOnOne },
  play: async ({ canvasElement }) => {
    await expect(
      within(canvasElement).getByText('Waiting on issue 12'),
    ).toBeInTheDocument();
    await expect(canvasElement.querySelector('.fd-bug-badge')).toBeNull();
  },
};

export const BugWaiting: Story = {
  name: 'Bug waiting on three issues',
  args: { row: { ...waitingOnThree, kind: 'bug' } },
  play: async ({ canvasElement }) => {
    const badges = canvasElement.querySelectorAll(
      '.fd-bug-badge, .fd-waiting-badge',
    );
    await expect([...badges].map((badge) => badge.className)).toEqual([
      'fd-bug-badge',
      'fd-waiting-badge',
    ]);
    await expect(
      within(canvasElement).getByText('Waiting on issue 12 and 2 more'),
    ).toBeInTheDocument();
  },
};
