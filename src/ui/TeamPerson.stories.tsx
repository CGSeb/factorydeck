import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, within } from 'storybook/test';
import { TeamBadge, TeamPerson } from './TeamPerson.tsx';

const meta = {
  component: TeamPerson,
  args: { name: 'Ada Lovelace', you: false },
} satisfies Meta<typeof TeamPerson>;

export default meta;

type Story = StoryObj<typeof meta>;

function avatarOf(canvasElement: HTMLElement): HTMLElement | null {
  return canvasElement.querySelector<HTMLElement>('.fd-team-avatar');
}

export const Person: Story = {
  play: async ({ canvasElement }) => {
    const avatar = avatarOf(canvasElement);
    await expect(avatar).toHaveTextContent('AL');
    await expect(avatar).toHaveAttribute('aria-hidden', 'true');
    await expect(within(canvasElement).queryByText('You')).toBeNull();
  },
};

export const OneWordName: Story = {
  args: { name: 'Zoë' },
  play: async ({ canvasElement }) => {
    await expect(avatarOf(canvasElement)).toHaveTextContent('Z');
  },
};

export const You: Story = {
  args: { you: true },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByText('You')).toBeVisible();
  },
};

export const Badges: Story = {
  render: () => (
    <p>
      <TeamBadge text="Manager" tone="accent" />{' '}
      <TeamBadge text="Dev" tone="neutral" />{' '}
      <TeamBadge text="Active" tone="success" />{' '}
      <TeamBadge text="Deactivated" tone="neutral" />
    </p>
  ),
  play: async ({ canvasElement }) => {
    const badges = [
      ...canvasElement.querySelectorAll<HTMLElement>('.fd-team-badge'),
    ].map(({ textContent, style }) => [textContent, style.background]);
    await expect(badges).toEqual([
      ['Manager', 'var(--fd-accent-soft)'],
      ['Dev', 'var(--fd-neutral-bg)'],
      ['Active', 'var(--fd-success-bg)'],
      ['Deactivated', 'var(--fd-neutral-bg)'],
    ]);
  },
};
