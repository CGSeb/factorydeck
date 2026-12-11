import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, within } from 'storybook/test';
import {
  BUGS_NOW,
  bugList,
  bugRow,
  bugsLoaderOf,
  fixedBugs,
  fixingBugs,
  openBugs,
} from './bug-fixtures.ts';
import { bugsAt, groupHeaders, groupNotes, stageStrip } from './bugs-story.ts';
import {
  NO_BUG_IN_STAGE_TEXT,
  NO_BUG_TEXT,
  NO_BUG_TICKETS_TEXT,
} from './bugs-view.ts';
import { BugsPage } from './BugsPage.tsx';
import { UNREACHABLE_MESSAGE } from './overview-api.ts';

const meta = {
  title: 'BugsPage/Layout',
  component: BugsPage,
  args: { loadBugs: bugsLoaderOf(), now: BUGS_NOW },
  decorators: [bugsAt('/bugs?period=7d')],
} satisfies Meta<typeof BugsPage>;

export default meta;

type Story = StoryObj<typeof meta>;

function header(canvasElement: HTMLElement): HTMLElement {
  const found = canvasElement.querySelector<HTMLElement>('.fd-page-header');
  if (found === null) throw new Error('No header card');
  return found;
}

function listCard(canvasElement: HTMLElement): HTMLElement {
  const found = canvasElement.querySelector<HTMLElement>('.fd-bugs-card');
  if (found === null) throw new Error('No list card');
  return found;
}

async function listShown(canvasElement: HTMLElement): Promise<void> {
  await within(canvasElement).findByRole('table');
}

export const GroupNotes: Story = {
  name: 'Each group with its note',
  parameters: { fixedOpen: true },
  play: async ({ canvasElement }) => {
    await listShown(canvasElement);
    await expect(header(canvasElement)).toContainElement(
      stageStrip(canvasElement),
    );
    await expect(listCard(canvasElement)).toContainElement(
      within(canvasElement).getByRole('table'),
    );
    await expect(groupHeaders(canvasElement)).toEqual([
      'Open2',
      'Fixing2',
      'Fixed5',
    ]);
    await expect(groupNotes(canvasElement)).toEqual([
      'longest open first',
      'latest activity first',
      'in the last 7 days',
    ]);
    const toggle = within(within(canvasElement).getByRole('table')).getByRole(
      'button',
      {
        name: 'Open 2',
      },
    );
    await expect(toggle).not.toHaveTextContent('longest open first');
  },
};

export const FoldedGroupNote: Story = {
  name: 'Folded Fixed keeps its note',
  play: async ({ canvasElement }) => {
    await listShown(canvasElement);
    await expect(
      within(within(canvasElement).getByRole('table')).getByRole('button', {
        name: 'Fixed 5',
      }),
    ).toHaveAttribute('aria-expanded', 'false');
    await expect(groupNotes(canvasElement).at(-1)).toBe('in the last 7 days');
  },
};

export const SelectedGroupNote: Story = {
  name: 'Selected group keeps its note',
  parameters: { entry: '/bugs?period=7d&stage=fixing' },
  play: async ({ canvasElement }) => {
    await listShown(canvasElement);
    await expect(groupHeaders(canvasElement)).toEqual(['Fixing2']);
    await expect(groupNotes(canvasElement)).toEqual(['latest activity first']);
  },
};

function fixedNoteStory(period: string, note: string): Story {
  return {
    name: `Fixed note at ${period}`,
    args: { loadBugs: bugsLoaderOf(bugList({ fixed: fixedBugs })) },
    parameters: { entry: `/bugs?period=${period}&stage=fixed` },
    play: async ({ canvasElement }) => {
      await listShown(canvasElement);
      await expect(groupNotes(canvasElement)).toEqual([note]);
    },
  };
}

export const FixedNoteToday = fixedNoteStory('today', 'today');
export const FixedNoteSevenDays = fixedNoteStory('7d', 'in the last 7 days');
export const FixedNoteThirtyDays = fixedNoteStory('30d', 'in the last 30 days');
export const FixedNoteAllTime = fixedNoteStory('all', 'all time');

export const FixedNoteFollowsThePeriod: Story = {
  parameters: { fixedOpen: true },
  play: async ({ canvasElement }) => {
    await listShown(canvasElement);
    await userEvent.click(
      within(canvasElement).getByRole('button', { name: 'All time' }),
    );
    await expect(
      await within(canvasElement).findByText('all time'),
    ).toBeVisible();
  },
};

function barWidths(canvasElement: HTMLElement): string[] {
  return [
    ...canvasElement.querySelectorAll<HTMLElement>('.fd-bugs-age-bar'),
  ].map((bar) => bar.querySelector<HTMLElement>('span')?.style.width ?? '');
}

export const AgeBars: Story = {
  name: 'Age bars, one and several rows',
  args: {
    loadBugs: bugsLoaderOf(
      bugList({ open: openBugs, fixing: fixingBugs.slice(0, 1) }),
    ),
  },
  play: async ({ canvasElement }) => {
    await listShown(canvasElement);
    const widths = barWidths(canvasElement);
    await expect(widths).toHaveLength(3);
    await expect(widths[0]).toBe('100%');
    await expect(Number.parseFloat(widths[1] ?? '')).toBeLessThan(100);
    await expect(widths[2]).toBe('100%');
    const groups = [...canvasElement.querySelectorAll('.fd-bugs-age-bar')].map(
      (bar) => bar.getAttribute('data-group'),
    );
    await expect(groups).toEqual(['open', 'open', 'fixing']);
    for (const bar of canvasElement.querySelectorAll('.fd-bugs-age-bar')) {
      await expect(bar).toHaveAttribute('aria-hidden', 'true');
    }
  },
};

const manyOpen = Array.from({ length: 22 }, (_, index) =>
  bugRow(20_000 + index, `Open bug ${String(index + 1)}`),
);

export const ShowMoreLastRow: Story = {
  name: 'Show more as the last row of its group',
  args: { loadBugs: bugsLoaderOf(bugList({ open: manyOpen })) },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const button = await canvas.findByRole('button', { name: 'Show more' });
    const row = button.closest('tr');
    await expect(row).toHaveClass('fd-bugs-more');
    await expect(row?.nextElementSibling).toBeNull();
    await expect(row?.closest('table')).toBe(canvas.getByRole('table'));
  },
};

export const NoBugInTheCard: Story = {
  name: 'No bug, inside the list card',
  args: { loadBugs: bugsLoaderOf(bugList()) },
  play: async ({ canvasElement }) => {
    const text = await within(canvasElement).findByText(NO_BUG_TEXT);
    await expect(listCard(canvasElement)).toContainElement(text);
    await expect(header(canvasElement)).toContainElement(
      stageStrip(canvasElement),
    );
  },
};

export const NoBugInStageInTheCard: Story = {
  name: 'No bug in this stage, inside the list card',
  args: { loadBugs: bugsLoaderOf(bugList({ open: openBugs })) },
  parameters: { entry: '/bugs?period=7d&stage=fixed' },
  play: async ({ canvasElement }) => {
    const text = await within(canvasElement).findByText(NO_BUG_IN_STAGE_TEXT);
    await expect(listCard(canvasElement)).toContainElement(text);
    await expect(header(canvasElement)).toContainElement(
      stageStrip(canvasElement),
    );
  },
};

export const NoBugTicketsCard: Story = {
  name: 'No bug tickets: header without the strip, message in a card',
  args: { loadBugs: bugsLoaderOf(bugList({}, false)) },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const text = await canvas.findByText(NO_BUG_TICKETS_TEXT);
    await expect(listCard(canvasElement)).toContainElement(text);
    await expect(header(canvasElement)).not.toContainElement(text);
    await expect(canvas.queryByRole('group', { name: 'Stages' })).toBeNull();
  },
};

export const UnreachableCard: Story = {
  name: 'Database unreachable, in a card',
  args: {
    loadBugs: () =>
      Promise.resolve({ status: 'unreachable', refreshSeconds: 3600 }),
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const text = await canvas.findByText(UNREACHABLE_MESSAGE);
    await expect(listCard(canvasElement)).toContainElement(text);
    await expect(canvas.queryByRole('group', { name: 'Stages' })).toBeNull();
  },
};
