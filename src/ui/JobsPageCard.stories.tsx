import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, within } from 'storybook/test';
import { heldMotionTimer } from './components/motion-timer.ts';
import { heldMotionFrame } from './components/story-motion.ts';
import {
  checkGroupTables,
  checkFirstPaint,
  checkNothingClipped,
  groupedCard,
} from './components/grouped-story.ts';
import { JOBS_NOW, filteringLoader, someJobs } from './jobs-fixtures.ts';
import { atJobsPath } from './jobs-page-story.ts';
import { JobsPage } from './JobsPage.tsx';
import { rowProject } from './row-title.ts';

const meta = {
  title: 'JobsPage/Card',
  component: JobsPage,
  args: { loadJobs: filteringLoader(someJobs), now: JOBS_NOW },
  decorators: [atJobsPath],
  parameters: { groupFolds: { ended: 'open' } },
} satisfies Meta<typeof JobsPage>;

export default meta;

type Story = StoryObj<typeof meta>;

const HEADINGS = ['Issue', 'State', 'Agent', 'Runner', 'Started by', 'When'];

async function card(canvasElement: HTMLElement): Promise<HTMLElement> {
  await within(canvasElement).findAllByRole('table');
  return groupedCard(canvasElement, 'Jobs');
}

export const SeveralOpenGroups: Story = {
  name: 'One card: Running cards, then one table per group',
  play: async ({ canvasElement }) => {
    const found = await card(canvasElement);
    const { open } = checkGroupTables(found, HEADINGS);
    await expect(open).toEqual(['Queued', 'Ended']);
    const box = found.querySelector('.fd-grouped-scroll');
    const running = within(found).getByRole('heading', {
      level: 2,
      name: /^Running/,
    });
    await expect(box).not.toContainElement(running);
    await expect(found.querySelectorAll('article')).not.toHaveLength(0);
  },
};

export const SeveralOpenGroupsDark: Story = {
  ...SeveralOpenGroups,
  name: 'One card, dark theme',
  globals: { theme: 'dark' },
};

export const EndedFolded: Story = {
  name: 'Ended folded shows only its heading',
  parameters: { groupFolds: { ended: 'folded' } },
  play: async ({ canvasElement }) => {
    const { open, folded } = checkGroupTables(
      await card(canvasElement),
      HEADINGS,
    );
    await expect(open).toEqual(['Queued']);
    await expect(folded).toEqual(['Ended']);
  },
};

export const AllProjects: Story = {
  name: 'All projects: the project under each title',
  parameters: { path: '/jobs' },
  play: async ({ canvasElement }) => {
    const found = await card(canvasElement);
    checkGroupTables(found, HEADINGS);
    for (const header of found.querySelectorAll('tbody th')) {
      await expect(rowProject(header)).not.toBeNull();
    }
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
  parameters: { path: '/jobs' },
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

const riseMotion = heldMotionTimer();

export const FirstPaint: Story = {
  name: 'First paint raises the first 8 rows across the group tables',
  decorators: [heldMotionFrame(riseMotion)],
  play: async ({ canvasElement }) => {
    await checkFirstPaint(await card(canvasElement), riseMotion, 2);
  },
};
