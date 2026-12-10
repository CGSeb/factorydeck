import type { Meta, StoryObj } from '@storybook/react-vite';
import { MemoryRouter } from 'react-router';
import { expect, fn, userEvent, waitFor, within } from 'storybook/test';
import { blockerAt, mergedBlocker, openBlocker } from './blocker-fixtures.ts';
import type { BuildIssue } from './build-api.ts';
import { queuedAnswer } from './build-fixtures.ts';
import { storyGate } from './story-gate.ts';
import {
  WaitingHarness,
  badgeOf,
  linesOf,
  openPopover,
  reloads,
} from './waiting-story.ts';

const meta = {
  title: 'WaitingBlockers/Focus',
  component: WaitingHarness,
  decorators: [
    (Story) => (
      <MemoryRouter>
        <Story />
      </MemoryRouter>
    ),
  ],
  args: {
    steps: [[openBlocker(12)]],
    buildIssue: fn<BuildIssue>((key) => Promise.resolve(queuedAnswer(key))),
  },
} satisfies Meta<typeof WaitingHarness>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Closing: Story = {
  name: 'Closing the pop-up',
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const badge = badgeOf(canvasElement);
    await openPopover(canvasElement);
    await userEvent.keyboard('{Escape}');
    await expect(canvas.queryByRole('dialog')).toBeNull();
    await expect(badge).toHaveFocus();
    await expect(badge).toHaveAttribute('aria-expanded', 'false');
    await userEvent.keyboard('{Enter}');
    await expect(await canvas.findByRole('dialog')).toBeInTheDocument();
    await userEvent.click(badge);
    await expect(canvas.queryByRole('dialog')).toBeNull();
    await expect(badge).toHaveFocus();
    await openPopover(canvasElement);
    await userEvent.click(document.body);
    await expect(canvas.queryByRole('dialog')).toBeNull();
    await openPopover(canvasElement);
  },
};

const held = storyGate();

export const RequestKeptWhileClosed: Story = {
  name: 'Request kept while the pop-up is closed',
  args: {
    steps: [[blockerAt(20, 'ready')]],
    buildIssue: fn<BuildIssue>(async (key) => {
      await held.passed();
      return queuedAnswer(key);
    }),
  },
  beforeEach: () => {
    held.close();
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const dialog = await openPopover(canvasElement);
    await userEvent.click(
      within(dialog).getByRole('button', { name: 'Build issue #20' }),
    );
    await expect(
      within(dialog).getByRole('button', { name: 'Build issue #20' }),
    ).toHaveTextContent('Queuing…');
    await userEvent.keyboard('{Escape}');
    await expect(canvas.queryByRole('dialog')).toBeNull();
    const again = await openPopover(canvasElement);
    const button = within(again).getByRole('button', {
      name: 'Build issue #20',
    });
    await expect(button).toHaveTextContent('Queuing…');
    await expect(button).toBeDisabled();
    held.open();
    await expect(
      await within(again).findByRole('link', {
        name: 'Queued job of issue #20',
      }),
    ).toHaveAttribute('href', '/jobs/120');
  },
};

const lineGone = reloads();

export const ReloadRemovesFocusedLine: Story = {
  name: 'Reload that removes the focused line',
  args: {
    steps: [
      [blockerAt(20, 'ready'), blockerAt(21, 'working')],
      [mergedBlocker(20), blockerAt(21, 'working')],
    ],
    reloader: lineGone,
  },
  play: async ({ canvasElement }) => {
    const dialog = await openPopover(canvasElement);
    within(dialog).getByRole('link', { name: '#20 Blocker 20' }).focus();
    lineGone.next();
    await waitFor(() => expect(linesOf(dialog)).toHaveLength(1));
    await expect(dialog).toHaveAccessibleName('Waiting on 1 issue');
    await waitFor(() => expect(dialog).toHaveFocus());
  },
};

const notWaiting = reloads();

export const NoLongerWaiting: Story = {
  name: 'Issue no longer waiting',
  args: {
    steps: [[blockerAt(20, 'ready')], [mergedBlocker(20)]],
    reloader: notWaiting,
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const dialog = await openPopover(canvasElement);
    within(dialog).getByRole('link', { name: '#20 Blocker 20' }).focus();
    notWaiting.next();
    await waitFor(() => expect(canvas.queryByRole('dialog')).toBeNull());
    await expect(
      canvas.queryByRole('button', { name: /^Waiting on/ }),
    ).toBeNull();
    await expect(
      canvasElement.querySelector('.fd-issue-card-title'),
    ).toHaveFocus();
  },
};

export const FollowsTheBadge: Story = {
  name: 'Follows the badge on scroll and resize',
  play: async ({ canvasElement }) => {
    const badge = badgeOf(canvasElement);
    let top = 100;
    badge.getBoundingClientRect = () => new DOMRect(40, top, 120, 20);
    const dialog = await openPopover(canvasElement);
    await waitFor(() => expect(dialog.style.top).toBe('124px'));
    await expect(dialog.dataset.side).toBe('below');
    top = 300;
    window.dispatchEvent(new Event('scroll'));
    await expect(dialog.style.top).toBe('324px');
    top = 200;
    window.dispatchEvent(new Event('resize'));
    await expect(dialog.style.top).toBe('224px');
  },
};
