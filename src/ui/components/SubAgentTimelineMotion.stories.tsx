import type { Meta, StoryObj } from '@storybook/react-vite';
import type { ReactElement } from 'react';
import { expect, userEvent, within } from 'storybook/test';
import {
  CHANGE_DATA,
  DARK,
  DataChange,
  LIGHT,
  expectGrows,
  reducedMotionFrame,
} from './chart-stories.ts';
import { surfaceFrame } from './story-frame.ts';
import { SubAgentTimeline } from './SubAgentTimeline.tsx';
import {
  type AgentSpec,
  CHECK,
  EXPLORE,
  FOUR,
  HEADINGS,
  REVIEW,
  WRITE,
  formatMark,
  spanOf,
  timelineAgents,
} from './timeline-fixtures.ts';

function timeline(
  specs: readonly AgentSpec[],
  last = 45,
  session = 'session-1',
): ReactElement {
  return (
    <SubAgentTimeline
      label="Sub-agents on the session clock"
      session={session}
      span={spanOf(0, last)}
      subAgents={timelineAgents(specs)}
      formatMark={formatMark}
      headings={HEADINGS}
    />
  );
}

function bars(canvasElement: HTMLElement): HTMLElement[] {
  return [...canvasElement.querySelectorAll<HTMLElement>('[data-bar]')];
}

async function change(canvasElement: HTMLElement): Promise<void> {
  await userEvent.click(
    within(canvasElement).getByRole('button', { name: CHANGE_DATA }),
  );
}

const meta = {
  title: 'Components/SubAgentTimeline/Motion',
  decorators: [surfaceFrame],
} satisfies Meta;

export default meta;

type Story = StoryObj<typeof meta>;

async function expectFirstPaint({
  canvasElement,
}: {
  canvasElement: HTMLElement;
}): Promise<void> {
  await expectGrows(canvasElement, '[data-bar]', 'fd-grow', true);
}

export const FirstPaintLight: Story = {
  name: 'First paint, light',
  globals: LIGHT,
  render: () => timeline(FOUR),
  play: expectFirstPaint,
};

export const FirstPaintDark: Story = {
  name: 'First paint, dark',
  globals: DARK,
  render: () => timeline(FOUR),
  play: expectFirstPaint,
};

const ENDED_LATER: AgentSpec[] = [
  EXPLORE,
  { ...WRITE, end: 29 },
  REVIEW,
  CHECK,
  {
    id: 'agent-5',
    description: 'Fix the review findings',
    role: 'builder',
    start: 40,
    end: 44,
    tokens: 20_000,
    workItem: 7,
  },
];

async function expectOwnChangeEases({
  canvasElement,
}: {
  canvasElement: HTMLElement;
}): Promise<void> {
  const before = bars(canvasElement);
  await change(canvasElement);
  const after = bars(canvasElement);
  await expect(after.slice(0, 4)).toEqual(before);
  await expect(after[1]?.style.transition).toContain(
    'width var(--fd-motion-appear) var(--fd-ease-appear)',
  );
  for (const index of [0, 2, 3]) {
    await expect(after[index]?.style.transition).toBe('none');
    await expect(after[index]?.style.width).toBe(before[index]?.style.width);
  }
  await expect(after[4]).toHaveClass('fd-grow');
}

export const AfterChangeLight: Story = {
  name: 'After a data change, light',
  globals: LIGHT,
  render: () => (
    <DataChange before={timeline(FOUR)} after={timeline(ENDED_LATER)} />
  ),
  play: expectOwnChangeEases,
};

export const AfterChangeDark: Story = {
  name: 'After a data change, dark',
  globals: DARK,
  render: () => (
    <DataChange before={timeline(FOUR)} after={timeline(ENDED_LATER)} />
  ),
  play: expectOwnChangeEases,
};

export const LiveSpanOnly: Story = {
  name: 'Live session, only the span moves',
  render: () => (
    <DataChange before={timeline(FOUR, 45)} after={timeline(FOUR, 60)} />
  ),
  play: async ({ canvasElement }) => {
    const before = bars(canvasElement).map((bar) => bar.style.left);
    await change(canvasElement);
    const after = bars(canvasElement);
    await expect(after.map((bar) => bar.style.left)).not.toEqual(before);
    for (const bar of after) {
      await expect(bar.style.transition).toBe('none');
    }
  },
};

export const AnotherSession: Story = {
  name: 'Another session grows again',
  render: () => (
    <DataChange
      before={timeline(FOUR, 45, 'session-1')}
      after={timeline(FOUR, 45, 'session-2')}
    />
  ),
  play: async ({ canvasElement }) => {
    const [first] = bars(canvasElement);
    await change(canvasElement);
    const [again] = bars(canvasElement);
    await expect(again).not.toBe(first);
    await expect(again).toHaveClass('fd-grow');
  },
};

export const ReducedMotion: Story = {
  name: 'Reduced motion',
  decorators: [reducedMotionFrame],
  render: () => timeline(FOUR),
  play: async ({ canvasElement }) => {
    await expect(bars(canvasElement)).toHaveLength(4);
  },
};
