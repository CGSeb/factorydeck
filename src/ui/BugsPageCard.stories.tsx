import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, within } from 'storybook/test';
import { heldMotionTimer } from './components/motion-timer.ts';
import { heldMotionFrame } from './components/story-motion.ts';
import {
  BUGS_NOW,
  bugList,
  bugRow,
  bugsLoaderOf,
  fixedBugs,
  fixingBugs,
  openBugs,
} from './bug-fixtures.ts';
import { CANCELLING_JOB, FIXING_JOB, QUEUED_JOB } from './build-fixtures.ts';
import { bugsAt } from './bugs-story.ts';
import { BugsPage } from './BugsPage.tsx';
import {
  checkGroupTables,
  checkFirstPaint,
  checkNothingClipped,
  groupedCard,
} from './components/grouped-story.ts';
import { APP } from './feature-fixtures.ts';

const meta = {
  title: 'BugsPage/Card',
  component: BugsPage,
  args: { loadBugs: bugsLoaderOf(), now: BUGS_NOW },
  decorators: [bugsAt('/bugs?period=7d')],
} satisfies Meta<typeof BugsPage>;

export default meta;

type Story = StoryObj<typeof meta>;

const HEADINGS = ['Bug', 'Stage', 'Age', 'Reproduced', 'Serenity', 'Job'];

async function card(canvasElement: HTMLElement): Promise<HTMLElement> {
  await within(canvasElement).findAllByRole('table');
  return groupedCard(canvasElement, 'Bugs');
}

export const SeveralOpenGroups: Story = {
  name: 'One card, one table per open group, Fixed folded',
  play: async ({ canvasElement }) => {
    const { open, folded } = checkGroupTables(
      await card(canvasElement),
      HEADINGS,
    );
    await expect(open).toEqual(['Open', 'Fixing']);
    await expect(folded).toEqual(['Fixed']);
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
    fixedOpen: true,
    entry: `/bugs?period=7d&project=${encodeURIComponent(APP)}`,
  },
  play: async ({ canvasElement }) => {
    const found = await card(canvasElement);
    const { open } = checkGroupTables(found, HEADINGS);
    await expect(open).toEqual(['Open', 'Fixing', 'Fixed']);
    await expect(found.querySelector('.fd-row-project')).toBeNull();
  },
};

const widestBugs = bugList({
  open: [
    ...openBugs,
    bugRow(91, 'Dates shift by a day', { stage: 'ready', job: QUEUED_JOB }),
  ],
  fixing: [
    ...fixingBugs,
    bugRow(92, 'Export stalls on large files', {
      stage: 'working',
      job: { ...FIXING_JOB, id: 92 },
    }),
    bugRow(93, 'Login loops after a reset', {
      stage: 'in-review',
      job: { ...CANCELLING_JOB, id: 93 },
    }),
  ],
  fixed: fixedBugs,
});

export const AtMinimumWidth: Story = {
  args: { loadBugs: bugsLoaderOf(widestBugs) },
  name: 'At the narrowest table, 600 px: no badge, button or figure clipped or wrapped',
  parameters: { fixedOpen: true },
  decorators: [
    (Story) => (
      <div style={{ width: '660px', maxWidth: '100%' }}>
        <Story />
      </div>
    ),
  ],
  play: async ({ canvasElement }) => {
    const found = await card(canvasElement);
    checkGroupTables(found, HEADINGS);
    checkNothingClipped(found);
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

const riseMotion = heldMotionTimer();

export const FirstPaint: Story = {
  name: 'First paint raises the first 8 rows across the group tables',
  decorators: [heldMotionFrame(riseMotion)],
  play: async ({ canvasElement }) => {
    await checkFirstPaint(await card(canvasElement), riseMotion, 2);
  },
};
