import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, within } from 'storybook/test';
import { heldMotionTimer } from './components/motion-timer.ts';
import { heldMotionFrame } from './components/story-motion.ts';
import { mixedSessions } from './codex-session-fixtures.ts';
import {
  checkGroupTables,
  checkFirstPaint,
  checkNothingClipped,
  groupedCard,
} from './components/grouped-story.ts';
import { listLoader, someSessions } from './session-fixtures.ts';
import { sessionsRouted } from './sessions-story.ts';
import { SessionsPage } from './SessionsPage.tsx';

const meta = {
  title: 'SessionsPage/Card',
  component: SessionsPage,
  args: { loadSessions: listLoader(someSessions) },
  decorators: [sessionsRouted],
} satisfies Meta<typeof SessionsPage>;

export default meta;

type Story = StoryObj<typeof meta>;

const HEADINGS = ['Title', 'Work item', 'Last activity', 'Duration', 'Tokens'];

async function card(canvasElement: HTMLElement): Promise<HTMLElement> {
  await within(canvasElement).findAllByRole('table');
  return groupedCard(canvasElement, 'Sessions');
}

export const SeveralOpenGroups: Story = {
  name: 'One card, one table per open group, Inactive folded',
  play: async ({ canvasElement }) => {
    const { open, folded } = checkGroupTables(
      await card(canvasElement),
      HEADINGS,
    );
    await expect(open).toEqual(['Working', 'Waiting for you']);
    await expect(folded).toEqual(['Inactive']);
  },
};

export const SeveralOpenGroupsDark: Story = {
  ...SeveralOpenGroups,
  name: 'One card, dark theme',
  globals: { theme: 'dark' },
};

export const OneProject: Story = {
  name: 'One project: no project under any title',
  parameters: {
    entry: '/sessions?period=all&project=%2Fhome%2Fdev%2Fexample-app',
    groupFolds: { inactive: 'open' },
  },
  play: async ({ canvasElement }) => {
    const found = await card(canvasElement);
    const { open } = checkGroupTables(found, HEADINGS);
    await expect(open.length).toBeGreaterThan(0);
    await expect(found.querySelector('.fd-row-project')).toBeNull();
  },
};

export const BothAgents: Story = {
  name: 'Two agents: the Agent column in every group',
  args: { loadSessions: listLoader(mixedSessions) },
  play: async ({ canvasElement }) => {
    checkGroupTables(await card(canvasElement), [
      'Title',
      'Agent',
      ...HEADINGS.slice(1),
    ]);
  },
};

export const At360px: Story = {
  name: 'At 360 px, one card per row, nothing scrolls sideways',
  decorators: [
    (Story) => (
      <div style={{ width: '360px', maxWidth: '100%' }}>
        <Story />
      </div>
    ),
  ],
  play: async ({ canvasElement }) => {
    const found = await card(canvasElement);
    const boxes = found.querySelectorAll('.fd-grouped-scroll');
    await expect(boxes).toHaveLength(1);
    await expect(boxes[0]?.scrollWidth).toBe(boxes[0]?.clientWidth);
  },
};

export const At360pxDark: Story = {
  ...At360px,
  name: 'At 360 px, dark theme',
  globals: { theme: 'dark' },
};

export const AtMinimumWidth: Story = {
  name: 'At the narrowest table, 600 px: no badge, button or figure clipped or wrapped',
  args: { loadSessions: listLoader(mixedSessions) },
  parameters: { groupFolds: { inactive: 'open' } },
  decorators: [
    (Story) => (
      <div style={{ width: '660px', maxWidth: '100%' }}>
        <Story />
      </div>
    ),
  ],
  play: async ({ canvasElement }) => {
    const found = await card(canvasElement);
    checkGroupTables(found, ['Title', 'Agent', ...HEADINGS.slice(1)]);
    checkNothingClipped(found);
  },
};

const riseMotion = heldMotionTimer();

export const FirstPaint: Story = {
  name: 'First paint raises the first 8 rows across the group tables',
  decorators: [heldMotionFrame(riseMotion)],
  play: async ({ canvasElement }) => {
    await checkFirstPaint(await card(canvasElement), riseMotion, 2);
  },
};
