import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import { IssueTimeline } from './IssueTimeline.tsx';
import { surfaceFrame } from './story-frame.ts';
import { TIMELINE_STEPS } from './work-fixtures.ts';
import type { TimelineMilestone } from './IssueTimeline.tsx';
import { SEVERAL_REPORTS } from './report-fixtures.ts';

function milestone(
  values: Omit<TimelineMilestone, 'id' | 'afterStep'>,
): TimelineMilestone[] {
  return [{ id: 'milestone-0', afterStep: 'step-2', ...values }];
}

function placed(canvasElement: HTMLElement): HTMLElement {
  const items = [
    ...canvasElement.querySelectorAll<HTMLElement>('.fd-timeline > li'),
  ];
  const item = items[3];
  if (item === undefined || !item.classList.contains('fd-timeline-milestone')) {
    throw new Error('No milestone after the third step');
  }
  return item;
}

const meta = {
  title: 'Components/IssueTimeline',
  component: IssueTimeline,
  decorators: [surfaceFrame],
  args: { steps: TIMELINE_STEPS },
} satisfies Meta<typeof IssueTimeline>;

export default meta;

type Story = StoryObj<typeof meta>;

export const FiveSteps: Story = {
  name: 'Five steps',
  play: async ({ canvasElement }) => {
    const list = canvasElement.querySelector('ol.fd-timeline');
    await expect(list).not.toBeNull();
    const steps =
      canvasElement.querySelectorAll<HTMLElement>('.fd-timeline-step');
    await expect(steps).toHaveLength(5);
    const [first, second] = steps;
    await expect(first?.querySelector('.fd-timeline-marker')).toHaveStyle({
      backgroundColor: TIMELINE_STEPS[0]?.color,
    });
    await expect(first).toHaveAttribute('data-role', 'spec checker');
    await expect(
      within(second ?? canvasElement).getAllByRole('link'),
    ).toHaveLength(2);
    await expect(
      within(second ?? canvasElement).getByRole('link', {
        name: 'Build issue #42',
      }),
    ).toHaveAttribute('href', '/sessions/s2');
    await expect(
      within(second ?? canvasElement).getByText('Mar 2, 09:40'),
    ).toBeInTheDocument();
  },
};

export const StepWithoutThreads: Story = {
  name: 'Step without threads',
  args: {
    steps: TIMELINE_STEPS.map((item, index) =>
      index === 3 ? { ...item, threads: [] } : item,
    ),
  },
  play: async ({ canvasElement }) => {
    const step = canvasElement.querySelectorAll('.fd-timeline-step')[3];
    await expect(step).toHaveTextContent('Shipped');
    await expect(step?.querySelector('ul')).toBeNull();
  },
};

export const RefusedReport: Story = {
  name: 'Refused report',
  args: {
    milestones: milestone({
      tone: 'warning',
      title:
        'Serenity 64/100 (threshold 80) · merge refused: below threshold, gates failed',
      detail: '2 Mar, 14:30',
      link: { href: 'https://git.example.com/demo/pull/57', text: '#57' },
    }),
  },
  play: async ({ canvasElement }) => {
    const item = placed(canvasElement);
    await expect(item).toHaveAttribute('data-tone', 'warning');
    await expect(item).toHaveTextContent('merge refused');
    await expect(
      within(item).queryAllByRole('tooltip', { hidden: true }),
    ).toHaveLength(0);
    await expect(
      within(canvasElement).getAllByRole('tooltip', { hidden: true }).length,
    ).toBeGreaterThan(0);
    await expect(item.querySelector('ul')).toBeNull();
    await expect(
      within(item).getByRole('link', { name: '#57' }),
    ).toHaveAttribute('href', 'https://git.example.com/demo/pull/57');
    await expect(
      within(canvasElement).getAllByRole('listitem').length,
    ).toBeGreaterThan(5);
  },
};

export const AllowedReport: Story = {
  name: 'Allowed report',
  args: {
    milestones: milestone({
      tone: 'success',
      title: 'Serenity 88/100 (threshold 80) · merge allowed',
      detail: '2 Mar, 15:10',
      link: { href: 'https://git.example.com/demo/pull/57', text: '#57' },
    }),
  },
  play: async ({ canvasElement }) => {
    const item = placed(canvasElement);
    await expect(item).toHaveAttribute('data-tone', 'success');
    await expect(item).toHaveTextContent('merge allowed');
  },
};

export const NeedsSpecAnswered: Story = {
  name: 'Needs spec answered',
  args: {
    milestones: milestone({
      tone: 'warning',
      title: 'Needs spec',
      detail: 'answered 2 Mar, 12:00',
    }),
  },
  play: async ({ canvasElement }) => {
    const item = placed(canvasElement);
    await expect(item).toHaveAttribute('data-tone', 'warning');
    await expect(item).toHaveTextContent('Needs specanswered 2 Mar, 12:00');
  },
};

export const NeedsSpecWaiting: Story = {
  name: 'Needs spec waiting',
  args: {
    milestones: milestone({
      tone: 'warning',
      title: 'Needs spec',
      detail: 'waiting for a person',
    }),
  },
  play: async ({ canvasElement }) => {
    await expect(placed(canvasElement)).toHaveTextContent(
      'Needs specwaiting for a person',
    );
  },
};

export const SeveralReports: Story = {
  name: 'Several reports, one without text',
  args: { milestones: SEVERAL_REPORTS },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const items = canvasElement.querySelectorAll<HTMLElement>(
      '.fd-timeline-milestone',
    );
    await expect(items).toHaveLength(3);
    const [withoutText, refused] = items;
    await expect(
      within(withoutText ?? canvasElement).queryByRole('button'),
    ).toBeNull();
    await expect(
      refused?.querySelector('.fd-timeline-detail'),
    ).toHaveTextContent(/^2 Mar, 14:30 · #57 · Details$/);
    const details = canvas.getByRole('button', {
      name: 'Details of the serenity report of 2 Mar, 14:30',
    });
    await expect(
      canvas.getByRole('button', {
        name: 'Details of the serenity report of 2 Mar, 15:10',
      }),
    ).toBeInTheDocument();
    await userEvent.click(details);
    const dialog = canvas.getByRole('dialog', {
      name: 'Serenity 64/100 (threshold 80)',
    });
    const close = within(dialog).getByRole('button', { name: 'Close' });
    await waitFor(() => expect(close).toHaveFocus());
    await userEvent.keyboard('{Escape}');
    await expect(canvas.queryByRole('dialog')).toBeNull();
    await expect(details).toHaveFocus();
    await userEvent.click(details);
    await userEvent.click(
      within(canvas.getByRole('dialog')).getByRole('button', { name: 'Close' }),
    );
    await expect(canvas.queryByRole('dialog')).toBeNull();
    await expect(details).toHaveFocus();
  },
};

export const LiveStepPulses: Story = {
  name: 'Pulse on the live step',
  args: {
    steps: TIMELINE_STEPS.map((item, index) =>
      index === 2 ? { ...item, live: true } : item,
    ),
  },
  play: async ({ canvasElement }) => {
    const markers = [
      ...canvasElement.querySelectorAll(
        '.fd-timeline-step .fd-timeline-marker',
      ),
    ];
    await expect(
      markers.map((marker) => marker.classList.contains('fd-pulse')),
    ).toEqual([false, false, true, false, false]);
  },
};

export const NoLiveStep: Story = {
  name: 'Pulse off',
  play: async ({ canvasElement }) => {
    await expect(canvasElement.querySelector('.fd-pulse')).toBeNull();
  },
};

export const OrchestrationShare: Story = {
  name: 'Orchestration row last',
  args: {
    steps: [
      ...TIMELINE_STEPS.slice(0, 2),
      {
        id: 'orchestration',
        role: 'Orchestration',
        color: 'var(--fd-accent)',
        title: 'Orchestration',
        detail: 'Share of the orchestrating sessions',
        counts: { input: 0, cacheWrite: 0, cacheRead: 300_000, output: 0 },
        costUsd: 0.4,
        threads: [],
        share: true,
      },
    ],
  },
  play: async ({ canvasElement }) => {
    const steps = canvasElement.querySelectorAll('.fd-timeline-step');
    await expect(steps[2]).toHaveAttribute('data-share', 'true');
    await expect(steps[0]).not.toHaveAttribute('data-share');
    await expect(steps[2]).toHaveTextContent(
      'Share of the orchestrating sessions',
    );
  },
};
