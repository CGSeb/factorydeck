import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, within } from 'storybook/test';
import { surfaceFrame } from './story-frame.ts';
import { SubAgentTimeline } from './SubAgentTimeline.tsx';
import {
  EXPLORE,
  FOUR,
  HEADINGS,
  formatMark,
  manyAgents,
  spanOf,
  WRITE,
  timelineAgents,
} from './timeline-fixtures.ts';

const meta = {
  title: 'Components/SubAgentTimeline',
  component: SubAgentTimeline,
  decorators: [surfaceFrame],
  args: {
    label: 'Sub-agents on the session clock',
    session: 'session-1',
    span: spanOf(0, 45),
    subAgents: timelineAgents(FOUR),
    formatMark,
    headings: HEADINGS,
  },
} satisfies Meta<typeof SubAgentTimeline>;

export default meta;

type Story = StoryObj<typeof meta>;

function marks(canvasElement: HTMLElement): string[] {
  return [...canvasElement.querySelectorAll('[data-time-mark]')].map(
    (mark) => mark.textContent,
  );
}

function lines(canvasElement: HTMLElement): HTMLElement[] {
  return [...canvasElement.querySelectorAll<HTMLElement>('[data-line]')];
}

function barOf(line: HTMLElement | undefined): HTMLElement | null {
  return line?.querySelector<HTMLElement>('[data-bar]') ?? null;
}

function metaOf(line: HTMLElement | undefined): string {
  return line?.querySelector('[data-meta]')?.textContent ?? '';
}

export const OneSubAgent: Story = {
  name: '1 sub-agent',
  args: { subAgents: timelineAgents(FOUR.slice(0, 1)) },
  play: async ({ canvasElement }) => {
    await expect(lines(canvasElement)).toHaveLength(1);
    await expect(metaOf(lines(canvasElement)[0])).toBe(
      'explorer · #7 · 4 Mar, 14:05 · 6 min',
    );
  },
};

export const FourSubAgents: Story = {
  name: '4 sub-agents',
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(
      canvas.getByRole('group', { name: 'Sub-agents on the session clock' }),
    ).toBeVisible();
    await expect(marks(canvasElement)).toEqual([
      '14:00',
      '14:15',
      '14:30',
      '14:45',
    ]);
    const bar = barOf(lines(canvasElement)[0]);
    await expect(bar?.style.left).toBe(`${String((5 / 45) * 100)}%`);
    await expect(Number.parseFloat(bar?.style.width ?? '')).toBeCloseTo(
      (6 / 45) * 100,
    );
    await expect(bar?.style.minWidth).toBe('4px');
    await expect(canvas.getAllByRole('row')).toHaveLength(5);
    const cells = [...(canvas.getAllByRole('row')[1]?.children ?? [])];
    await expect(cells.map((cell) => cell.textContent)).toEqual([
      'Explore the runners API',
      'explorer',
      '#7',
      '4 Mar, 14:05',
      '6 min',
      '48.0K',
    ]);
  },
};

export const TwelveSubAgents: Story = {
  name: '12 sub-agents',
  args: { span: spanOf(0, 45), subAgents: timelineAgents(manyAgents(12)) },
  play: async ({ canvasElement }) => {
    await expect(lines(canvasElement)).toHaveLength(12);
    await expect(barOf(lines(canvasElement)[11])?.style.animationDelay).toBe(
      'calc(8 * var(--fd-motion-stagger))',
    );
  },
};

const EDGES = timelineAgents([
  {
    description: 'Read one file',
    role: 'explorer',
    start: 2,
    end: 2.1,
    tokens: 900,
    workItem: 7,
  },
  {
    description:
      'Compare every runner status across the three projects and write down where the labels disagree with the board',
    role: 'reviewer',
    start: 10,
    end: 30,
    tokens: 52_000,
    workItem: 7,
  },
  {
    description: 'Waiting to start',
    role: 'builder',
    start: null,
    end: null,
    tokens: 0,
    workItem: 7,
  },
  {
    description: 'Still running',
    role: 'builder',
    start: 40,
    end: null,
    tokens: 8_000,
    workItem: 7,
  },
]);

export const MissingTimesAndShortBar: Story = {
  name: 'Very short, long description, no start, no end',
  args: { subAgents: EDGES },
  play: async ({ canvasElement }) => {
    const [short, long, running, waiting] = lines(canvasElement);
    await expect(barOf(short)?.style.minWidth).toBe('4px');
    await expect(
      long?.querySelector('[data-name]')?.hasAttribute('title'),
    ).toBe(false);
    await expect(barOf(waiting)).toBeNull();
    await expect(metaOf(waiting)).toBe('builder · #7 · — · —');
    await expect(barOf(running)?.dataset['bar']).toBe('mark');
    await expect(barOf(running)?.style.width).toBe('4px');
  },
};

export const LongDescriptionTooltip: Story = {
  name: 'Long description, hovered',
  args: { subAgents: EDGES },
  play: async ({ canvasElement }) => {
    const name = lines(canvasElement)[1]?.querySelector('[data-name]');
    if (name == null) throw new Error('No name');
    await userEvent.hover(name);
    await expect(
      canvasElement.querySelector('[data-tooltip]')?.textContent,
    ).toMatch(/where the labels disagree with the board$/);
    await userEvent.unhover(name);
    await expect(canvasElement.querySelector('[data-tooltip]')).toBeNull();
  },
};

export const EmptyDescription: Story = {
  name: 'Empty description',
  args: {
    subAgents: timelineAgents([
      { ...EXPLORE, description: '', agentType: 'Explore' },
    ]),
  },
  play: async ({ canvasElement }) => {
    await expect(
      lines(canvasElement)[0]?.querySelector('[data-name]')?.textContent,
    ).toBe('Explore');
  },
};

export const ZeroLengthSpan: Story = {
  name: 'Span of zero length',
  args: {
    span: spanOf(5, 5),
    subAgents: timelineAgents([{ ...EXPLORE, start: 5, end: 5 }]),
  },
  play: async ({ canvasElement }) => {
    await expect(marks(canvasElement)).toEqual(['14:05', '', '', '']);
    const bar = barOf(lines(canvasElement)[0]);
    await expect(bar?.style.left).toBe('0%');
    await expect(bar?.style.width).toBe('0%');
    await expect(bar?.style.minWidth).toBe('4px');
  },
};

export const AcrossMidnight: Story = {
  name: 'Span crossing midnight',
  args: {
    span: spanOf(9 * 60 + 30, 11 * 60 + 30),
    subAgents: timelineAgents([
      { ...WRITE, start: 9 * 60 + 40, end: 10 * 60 + 50 },
    ]),
  },
  play: async ({ canvasElement }) => {
    await expect(marks(canvasElement)).toEqual([
      '4 Mar, 23:30',
      '5 Mar, 00:10',
      '5 Mar, 00:50',
      '5 Mar, 01:30',
    ]);
  },
};

export const UnknownSpan: Story = {
  name: 'Session span unknown',
  args: { span: spanOf(null, null) },
  play: async ({ canvasElement }) => {
    await expect(marks(canvasElement)).toEqual([]);
    for (const line of lines(canvasElement)) {
      await expect(barOf(line)).toBeNull();
    }
  },
};

export const WorkItemLinkAndNone: Story = {
  name: 'A work item link, and no work item',
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getAllByRole('link', { name: '#7' })).toHaveLength(3);
    await expect(metaOf(lines(canvasElement)[3])).toBe(
      'explorer · — · 4 Mar, 14:33 · 3 min',
    );
  },
};

export const StackedAt360: Story = {
  name: 'Stacked at 360 px',
  parameters: { layout: 'fullscreen' },
  decorators: [
    (Story) => (
      <div style={{ width: '328px' }}>
        <Story />
      </div>
    ),
  ],
  play: async ({ canvasElement }) => {
    await expect(lines(canvasElement)).toHaveLength(4);
  },
};

export const NoSubAgents: Story = {
  name: 'No sub-agents, nothing drawn',
  args: { subAgents: [] },
  render: (args) => (
    <>
      <p>No sub-agents.</p>
      <SubAgentTimeline {...args} />
    </>
  ),
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).queryByRole('group')).toBeNull();
  },
};
