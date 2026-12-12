import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, within } from 'storybook/test';
import { GroupStrip } from './GroupStrip.tsx';

const NOTED_GROUPS = [
  { group: 'queued', label: 'Queued', marker: { stage: 'in-review' } },
  { group: 'running', label: 'Running', marker: { stage: 'working' } },
  {
    group: 'ended',
    label: 'Ended',
    marker: { color: 'var(--fd-muted)' },
    note: '3 finished · 0 failed · 1 cancelled',
  },
] as const;

const meta = {
  component: GroupStrip,
  args: {
    label: 'States',
    value: null,
    onChange: fn(),
    items: NOTED_GROUPS.map((item, index) => ({ ...item, count: index + 2 })),
  },
} satisfies Meta<typeof GroupStrip>;

export default meta;

type Story = StoryObj<typeof meta>;

function buttonTexts(canvasElement: HTMLElement): string[] {
  return within(canvasElement)
    .getAllByRole('button')
    .map((button) => button.textContent);
}

export const NoteBesideACount: Story = {
  name: 'Note beside a count',
  args: {
    label: 'States',
    items: NOTED_GROUPS.map((item, index) => ({ ...item, count: index + 2 })),
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(
      canvas.getByText('3 finished · 0 failed · 1 cancelled'),
    ).toBeVisible();
    await expect(canvas.getByRole('button', { name: 'Ended 4' })).toBeVisible();
  },
};

export const PendingCounts: Story = {
  name: 'Pending counts',
  args: { label: 'States', items: NOTED_GROUPS, pending: true },
  play: async ({ canvasElement }) => {
    await expect(
      canvasElement.querySelectorAll('.fd-group-strip-count-skeleton'),
    ).toHaveLength(3);
    await expect(
      canvasElement.querySelector('.fd-group-strip-note'),
    ).toHaveAttribute('aria-hidden', 'true');
    await expect(buttonTexts(canvasElement)).toEqual([
      'Queued',
      'Running',
      'Ended',
    ]);
  },
};

export const PendingCountsDark: Story = {
  ...PendingCounts,
  name: 'Pending counts, dark',
  globals: { theme: 'dark' },
};

export const NoteWithSelectionDark: Story = {
  name: 'Note with a selection, dark',
  args: { value: 'ended' },
  globals: { theme: 'dark' },
  play: async ({ canvasElement }) => {
    await expect(
      within(canvasElement).getByRole('button', { pressed: true }),
    ).toHaveTextContent('Ended4');
  },
};
