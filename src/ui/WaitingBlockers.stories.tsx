import type { Meta, StoryObj } from '@storybook/react-vite';
import { MemoryRouter } from 'react-router';
import { expect, fn, userEvent, waitFor, within } from 'storybook/test';
import {
  blockerAt,
  mergedBlocker,
  openBlocker,
  unknownBlocker,
} from './blocker-fixtures.ts';
import type { BuildIssue } from './build-api.ts';
import { QUEUED_JOB, queuedAnswer } from './build-fixtures.ts';
import {
  WAITING_PROJECT as PROJECT,
  WaitingHarness,
  badgeOf,
  linesOf,
  openPopover,
} from './waiting-story.ts';

const meta = {
  title: 'WaitingBlockers',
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

export const OneBlocker: Story = {
  name: 'One blocker',
  play: async ({ canvasElement }) => {
    const badge = badgeOf(canvasElement);
    await expect(badge).toHaveAccessibleName('Waiting on issue 12');
    await expect(badge).toHaveAttribute('aria-expanded', 'false');
    await expect(badge).toHaveAttribute('data-tone', 'warning');
    await expect(badge.closest('a')).toBeNull();
    const dialog = await openPopover(canvasElement);
    await expect(dialog).toHaveAccessibleName('Waiting on 1 issue');
    await expect(badge).toHaveAttribute('aria-expanded', 'true');
    await expect(badge).toHaveAttribute('aria-controls', dialog.id);
    await waitFor(() => expect(dialog).toHaveFocus());
    const [line] = linesOf(dialog);
    const link = within(dialog).getByRole('link');
    await expect(link).toHaveTextContent('#12 Blocker 12');
    await expect(link).toHaveAttribute(
      'href',
      `/features/12?project=${encodeURIComponent(PROJECT)}&period=7d`,
    );
    await expect(line).toHaveTextContent(/Working$/);
    await expect(within(dialog).queryByRole('button')).toBeNull();
  },
};

export const EveryLineEnd: Story = {
  name: 'Several blockers with every kind of line end',
  args: {
    steps: [
      [
        blockerAt(24, 'ready', { waitingOn: ['30', '31'] }),
        unknownBlocker(77),
        blockerAt(21, 'ready', { kind: 'bug', title: 'Lost filter' }),
        blockerAt(23, 'needs-spec'),
        mergedBlocker(9),
        blockerAt(22, 'working', { job: QUEUED_JOB }),
        blockerAt(20, 'ready'),
      ],
    ],
  },
  play: async ({ canvasElement }) => {
    await expect(badgeOf(canvasElement)).toHaveTextContent('Waiting on #20 +5');
    const dialog = await openPopover(canvasElement);
    await expect(dialog).toHaveAccessibleName('Waiting on 6 issues');
    const lines = linesOf(dialog);
    await expect(
      lines.map(
        (line) => line.querySelector('.fd-waiting-line-ref')?.textContent,
      ),
    ).toEqual(['#20', '#21', '#22', '#23', '#24', '#77']);
    const box = within(dialog);
    const build = box.getByRole('button', { name: 'Build issue #20' });
    await expect(build).toHaveTextContent('Build');
    await expect(build).not.toHaveAttribute('title');
    await expect(
      box.getByRole('button', { name: 'Fix bug #21' }),
    ).toHaveTextContent('Fix');
    await expect(
      box.getByRole('link', { name: 'Queued job of issue #22' }),
    ).toHaveAttribute('href', '/jobs/31');
    await expect(lines[3]).toHaveTextContent(/Needs spec$/);
    await expect(
      box.getByRole('button', { name: 'Build issue #24' }),
    ).toHaveAttribute('title', 'Starts once #30 +1 is merged or closed');
    await expect(
      within(dialog).getByRole('link', { name: /^#21 Lost filter$/ }),
    ).toHaveAttribute(
      'href',
      `/bugs/21?project=${encodeURIComponent(PROJECT)}&period=7d`,
    );
  },
};

export const QueueInARow: Story = {
  name: 'Several blockers queued in a row',
  args: {
    steps: [
      [
        blockerAt(24, 'ready', { waitingOn: ['30', '31'] }),
        unknownBlocker(77),
        blockerAt(21, 'ready', { kind: 'bug', title: 'Lost filter' }),
        blockerAt(23, 'needs-spec'),
        mergedBlocker(9),
        blockerAt(22, 'working', { job: QUEUED_JOB }),
        blockerAt(20, 'ready'),
      ],
    ],
  },
  play: async ({ canvasElement, args }) => {
    const dialog = await openPopover(canvasElement);
    const box = within(dialog);
    const build = box.getByRole('button', { name: 'Build issue #20' });
    await userEvent.click(build);
    const queued = await box.findByRole('link', {
      name: 'Queued job of issue #20',
    });
    await expect(queued).toHaveAttribute('href', '/jobs/120');
    await waitFor(() => expect(queued).toHaveFocus());
    await userEvent.click(box.getByRole('button', { name: 'Fix bug #21' }));
    await expect(
      await box.findByRole('link', { name: 'Queued job of issue #21' }),
    ).toHaveAttribute('href', '/jobs/121');
    await expect(args.buildIssue).toHaveBeenCalledWith({
      project: PROJECT,
      reference: '20',
    });
    await expect(args.buildIssue).toHaveBeenCalledWith({
      project: PROJECT,
      reference: '21',
    });
    await expect(within(canvasElement).getByRole('dialog')).toBe(dialog);
  },
};

export const UnknownBlocker: Story = {
  name: 'Unknown blocker',
  args: { steps: [[unknownBlocker(77)]] },
  play: async ({ canvasElement }) => {
    const dialog = await openPopover(canvasElement);
    const [line] = linesOf(dialog);
    await expect(line).toHaveTextContent(/^#77 · Not collected$/);
    await expect(within(dialog).getByText('Not collected')).toHaveAttribute(
      'data-muted',
    );
    await expect(within(dialog).queryByRole('link')).toBeNull();
    await expect(within(dialog).queryByRole('button')).toBeNull();
    await expect(dialog.querySelector('[data-tone]')).toBeNull();
  },
};

export const Refusal: Story = {
  name: 'Refusal',
  args: {
    steps: [[blockerAt(20, 'ready')]],
    buildIssue: fn<BuildIssue>(() =>
      Promise.resolve({
        status: 'refused',
        message: 'Issue #20 already has a job',
        jobId: 31,
      }),
    ),
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const dialog = await openPopover(canvasElement);
    await userEvent.click(
      within(dialog).getByRole('button', { name: 'Build issue #20' }),
    );
    const alert = await within(dialog).findByRole('alert');
    await expect(alert).toHaveTextContent(
      'Issue #20 already has a job Open its job',
    );
    await expect(alert).toHaveClass('fd-build-message');
    await expect(
      within(alert).getByRole('link', { name: 'Open its job' }),
    ).toHaveAttribute('href', '/jobs/31');
    await userEvent.keyboard('{Escape}');
    await expect(canvas.queryByRole('dialog')).toBeNull();
    const again = await openPopover(canvasElement);
    await expect(within(again).getByRole('alert')).toHaveTextContent(
      'Issue #20 already has a job',
    );
  },
};

const LONG_TITLE =
  'Show the cost of every role of every session of the issue on its page, split by model and by kind of token, with a total per day';

export const LongTitle: Story = {
  name: 'Long title',
  args: { steps: [[blockerAt(20, 'ready', { title: LONG_TITLE })]] },
  play: async ({ canvasElement }) => {
    const dialog = await openPopover(canvasElement);
    const link = within(dialog).getByRole('link');
    await expect(link).toHaveTextContent(`#20 ${LONG_TITLE}`);
    await expect(link).toHaveClass('fd-waiting-line-link');
    await expect(link.querySelector('.fd-waiting-line-ref')).toHaveTextContent(
      /^#20$/,
    );
  },
};

const MANY = Array.from({ length: 24 }, (_, index) =>
  blockerAt(40 + index, 'working'),
).toReversed();

export const LongList: Story = {
  name: 'Long list',
  args: { steps: [MANY] },
  play: async ({ canvasElement }) => {
    const dialog = await openPopover(canvasElement);
    await expect(dialog).toHaveAccessibleName('Waiting on 24 issues');
    const lines = linesOf(dialog);
    await expect(lines).toHaveLength(24);
    await expect(lines[0]).toHaveTextContent(/^#40 Blocker 40/);
    await expect(lines.at(-1)).toHaveTextContent(/^#63 Blocker 63/);
    await expect(
      dialog.querySelector('.fd-waiting-pop-list > .fd-waiting-lines'),
    ).not.toBeNull();
  },
};

export const CannotQueueJobs: Story = {
  name: 'Account that cannot queue jobs',
  args: {
    steps: [
      [
        blockerAt(20, 'ready'),
        blockerAt(21, 'ready', { kind: 'bug' }),
        blockerAt(22, 'ready', { job: QUEUED_JOB }),
      ],
    ],
    canQueue: false,
  },
  play: async ({ canvasElement }) => {
    const dialog = await openPopover(canvasElement);
    await expect(within(dialog).queryByRole('button')).toBeNull();
    const [first, second] = linesOf(dialog);
    await expect(first).toHaveTextContent(/Ready$/);
    await expect(second).toHaveTextContent(/Ready$/);
    await expect(
      within(dialog).getByRole('link', { name: 'Queued job of issue #22' }),
    ).toHaveAttribute('href', '/jobs/31');
  },
};

export const OpenDark: Story = {
  name: 'Open, dark',
  globals: { theme: 'dark' },
  play: async ({ canvasElement }) => {
    const dialog = await openPopover(canvasElement);
    await expect(dialog).toHaveAccessibleName('Waiting on 1 issue');
  },
};
