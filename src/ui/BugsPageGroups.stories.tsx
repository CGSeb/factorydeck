import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, mocked, userEvent, waitFor, within } from 'storybook/test';
import type { LoadBugs } from './bugs-api.ts';
import {
  BUGS_NOW,
  bugList,
  bugRow,
  bugsLoaderOf,
  bugsResponse,
  fixedBugs,
  openBugs,
  someBugs,
} from './bug-fixtures.ts';
import { bugsAt, groupHeaders, stageStrip, stripTexts } from './bugs-story.ts';
import { NO_BUG_IN_STAGE_TEXT, NO_BUG_TEXT } from './bugs-view.ts';
import { BugsPage } from './BugsPage.tsx';
import { address, rowHeaders } from './features-story.ts';
import { heldAfterFirst, storyGate } from './story-gate.ts';
import { heldMotionTimer } from './components/motion-timer.ts';
import { heldMotionFrame, settleMotion } from './components/story-motion.ts';
import { titled } from './row-title.ts';

const showMoreMotion = heldMotionTimer();

const meta = {
  title: 'BugsPage/Groups',
  component: BugsPage,
  args: { loadBugs: bugsLoaderOf(), now: BUGS_NOW },
  decorators: [bugsAt('/bugs?period=7d')],
} satisfies Meta<typeof BugsPage>;

export default meta;

type Story = StoryObj<typeof meta>;

const STRIP = ['Open2', 'Fixing2', 'Fixed5'];

function table(canvasElement: HTMLElement): HTMLElement {
  return within(canvasElement).getByRole('region', { name: 'Bugs' });
}

function groupToggle(canvasElement: HTMLElement, name: string): HTMLElement {
  return within(table(canvasElement)).getByRole('button', {
    name: new RegExp(`^${name} \\d+$`),
  });
}

function stageButton(canvasElement: HTMLElement, name: string): HTMLElement {
  return within(stageStrip(canvasElement)).getByRole('button', {
    name: new RegExp(`^${name} \\d+$`),
  });
}

async function listShown(canvasElement: HTMLElement): Promise<void> {
  await within(canvasElement).findByRole('group', { name: 'Stages' });
}

export const FixedFoldedByDefault: Story = {
  play: async ({ canvasElement }) => {
    await listShown(canvasElement);
    await expect(stripTexts(canvasElement)).toEqual(STRIP);
    await expect(
      within(stageStrip(canvasElement)).queryByRole('button', {
        pressed: true,
      }),
    ).toBeNull();
    await expect(
      [...stageStrip(canvasElement).querySelectorAll('.fd-group-strip-tokens')]
        .length,
    ).toBe(3);
    await expect(groupHeaders(canvasElement)).toEqual(STRIP);
    await expect(groupToggle(canvasElement, 'Open')).toHaveAttribute(
      'aria-expanded',
      'true',
    );
    await expect(groupToggle(canvasElement, 'Fixing')).toHaveAttribute(
      'aria-expanded',
      'true',
    );
    await expect(groupToggle(canvasElement, 'Fixed')).toHaveAttribute(
      'aria-expanded',
      'false',
    );
    await expect(rowHeaders(canvasElement)).toEqual([
      'Export drops the last row (#72)',
      'Wrong total on the invoice (#75)',
      'Login loops on refresh (#77)',
      'Search ignores accents (#76)',
    ]);
  },
};

export const FixedOpened: Story = {
  play: async ({ canvasElement }) => {
    await listShown(canvasElement);
    await userEvent.click(groupToggle(canvasElement, 'Fixed'));
    await expect(groupToggle(canvasElement, 'Fixed')).toHaveAttribute(
      'aria-expanded',
      'true',
    );
    await expect(rowHeaders(canvasElement)).toHaveLength(9);
    await expect(window.localStorage.getItem('factorydeck.bugs.groups')).toBe(
      '{"fixed":"open"}',
    );
    await userEvent.click(groupToggle(canvasElement, 'Open'));
    await expect(rowHeaders(canvasElement)).toHaveLength(7);
    await expect(window.localStorage.getItem('factorydeck.bugs.groups')).toBe(
      '{"open":"folded","fixed":"open"}',
    );
  },
};

export const RememberedFixedOpen: Story = {
  parameters: { fixedOpen: true },
  play: async ({ canvasElement }) => {
    await listShown(canvasElement);
    await expect(groupToggle(canvasElement, 'Fixed')).toHaveAttribute(
      'aria-expanded',
      'true',
    );
    await expect(rowHeaders(canvasElement)).toHaveLength(9);
  },
};

const stageLoader = fn(bugsLoaderOf());

export const StageSelected: Story = {
  args: { loadBugs: stageLoader },
  parameters: { entry: '/bugs?period=7d&stage=fixed' },
  play: async ({ canvasElement }) => {
    await listShown(canvasElement);
    const calls = mocked(stageLoader).mock.calls.length;
    await expect(stageButton(canvasElement, 'Fixed')).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    await expect(groupHeaders(canvasElement)).toEqual(['Fixed5']);
    await expect(
      within(table(canvasElement)).queryByRole('button', { name: /^Fixed/ }),
    ).toBeNull();
    await expect(rowHeaders(canvasElement)).toHaveLength(5);
    await userEvent.click(stageButton(canvasElement, 'Fixing'));
    await expect(address(canvasElement)).toHaveTextContent(
      /^\/bugs\?period=7d&stage=fixing$/,
    );
    await expect(groupHeaders(canvasElement)).toEqual(['Fixing2']);
    await expect(stripTexts(canvasElement)).toEqual(STRIP);
    await userEvent.click(stageButton(canvasElement, 'Fixing'));
    await expect(address(canvasElement)).toHaveTextContent(
      /^\/bugs\?period=7d$/,
    );
    await expect(groupHeaders(canvasElement)).toEqual(STRIP);
    await expect(groupToggle(canvasElement, 'Fixed')).toHaveAttribute(
      'aria-expanded',
      'false',
    );
    await expect(mocked(stageLoader).mock.calls).toHaveLength(calls);
  },
};

export const StageWithNoBug: Story = {
  args: {
    loadBugs: bugsLoaderOf(bugList({ open: openBugs, fixed: fixedBugs })),
  },
  parameters: { entry: '/bugs?period=7d&stage=fixing' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findByText(NO_BUG_IN_STAGE_TEXT);
    await expect(canvas.queryByRole('table')).toBeNull();
    await expect(stripTexts(canvasElement)).toEqual([
      'Open2',
      'Fixing0',
      'Fixed5',
    ]);
    await expect(stageButton(canvasElement, 'Fixing')).toHaveAttribute(
      'aria-pressed',
      'true',
    );
  },
};

export const StageWithNoBugAtAll: Story = {
  args: { loadBugs: bugsLoaderOf(bugList()) },
  parameters: { entry: '/bugs?period=7d&stage=open' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findByText(NO_BUG_IN_STAGE_TEXT);
    await expect(canvas.queryByText(NO_BUG_TEXT)).toBeNull();
  },
};

export const UnknownStage: Story = {
  parameters: { entry: '/bugs?period=7d&stage=Fixed&stage=open' },
  play: async ({ canvasElement }) => {
    await listShown(canvasElement);
    await expect(
      within(stageStrip(canvasElement)).queryByRole('button', {
        pressed: true,
      }),
    ).toBeNull();
    await expect(groupHeaders(canvasElement)).toEqual(STRIP);
  },
};

export const StageKeptOnPeriodChange: Story = {
  parameters: { entry: '/bugs?period=7d&stage=fixing' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await listShown(canvasElement);
    await userEvent.click(canvas.getByRole('button', { name: 'Last 30 days' }));
    await expect(address(canvasElement)).toHaveTextContent(
      /^\/bugs\?period=30d&stage=fixing$/,
    );
    await expect(
      canvas.getByRole('link', { name: 'Search ignores accents (#76)' }),
    ).toHaveAttribute('href', expect.not.stringContaining('stage'));
  },
};

const manyOpen = Array.from({ length: 25 }, (_, index) =>
  bugRow(10_000 + index, `Open bug ${String(index + 1)}`),
);

export const ShowMoreKept: Story = {
  args: { loadBugs: bugsLoaderOf(bugList({ open: manyOpen })) },
  decorators: [heldMotionFrame(showMoreMotion)],
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findByRole('rowheader', {
      name: titled('Open bug 1 (#10000)'),
    });
    await userEvent.click(canvas.getByRole('button', { name: 'Show more' }));
    await expect(rowHeaders(canvasElement)).toHaveLength(25);
    await userEvent.click(groupToggle(canvasElement, 'Open'));
    await expect(canvas.queryAllByRole('rowheader')).toHaveLength(0);
    await settleMotion(showMoreMotion, canvasElement);
    await userEvent.click(groupToggle(canvasElement, 'Open'));
    await expect(rowHeaders(canvasElement)).toHaveLength(25);
    await userEvent.click(stageButton(canvasElement, 'Fixing'));
    await expect(canvas.getByText(NO_BUG_IN_STAGE_TEXT)).toBeVisible();
    await userEvent.click(stageButton(canvasElement, 'Fixing'));
    await expect(rowHeaders(canvasElement)).toHaveLength(25);
  },
};

const reload = storyGate();

function heldReloadLoader(): LoadBugs {
  return heldAfterFirst(reload, (call) =>
    bugsResponse(call === 1 ? someBugs : bugList({ open: openBugs })),
  );
}

export const ReloadKeepsStrip: Story = {
  args: { loadBugs: heldReloadLoader() },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await listShown(canvasElement);
    await userEvent.click(canvas.getByRole('button', { name: 'Last 30 days' }));
    await expect(address(canvasElement)).toHaveTextContent(/period=30d/);
    await expect(stripTexts(canvasElement)).toEqual(STRIP);
    await expect(rowHeaders(canvasElement)).toHaveLength(4);
    reload.open();
    await waitFor(() =>
      expect(stripTexts(canvasElement)).toEqual(['Open2', 'Fixing0', 'Fixed0']),
    );
  },
};

const moreReload = storyGate();

export const ShowMoreKeptWhileReloading: Story = {
  args: {
    loadBugs: heldAfterFirst(moreReload, () =>
      bugsResponse(bugList({ open: manyOpen })),
    ),
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findByRole('rowheader', {
      name: titled('Open bug 1 (#10000)'),
    });
    await userEvent.click(canvas.getByRole('button', { name: 'Show more' }));
    await expect(rowHeaders(canvasElement)).toHaveLength(25);
    await userEvent.click(canvas.getByRole('button', { name: 'Last 30 days' }));
    await expect(address(canvasElement)).toHaveTextContent(/period=30d/);
    await expect(rowHeaders(canvasElement)).toHaveLength(25);
    moreReload.open();
    await waitFor(() => expect(rowHeaders(canvasElement)).toHaveLength(20));
  },
};
