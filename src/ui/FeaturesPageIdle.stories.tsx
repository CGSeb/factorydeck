import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, within } from 'storybook/test';
import type { FeatureRow } from '../features/types.ts';
import {
  APP,
  featureList,
  featuresLoaderOf,
  featuresResponse,
  found,
  withoutCall,
} from './feature-fixtures.ts';
import {
  bugWithoutSession,
  closedWithoutCall,
  mergedWithoutCall,
  mixedFeatures,
  readyWithoutSession,
  workedElsewhere,
} from './feature-idle-fixtures.ts';
import { groupToggleTexts } from './components/grouped-story.ts';
import type { LoadFeatures } from './features-api.ts';
import { FeaturesPage } from './FeaturesPage.tsx';
import {
  ENDED_GROUPS_OPEN,
  routed,
  rowHeaders,
  withGroupFolds,
} from './features-story.ts';
import { titled } from './row-title.ts';

const featureWithoutSession: FeatureRow = {
  ...bugWithoutSession,
  kind: 'feature',
};

const meta = {
  component: FeaturesPage,
  args: {
    loadFeatures: featuresLoaderOf(
      mixedFeatures.map((row) =>
        row === bugWithoutSession ? featureWithoutSession : row,
      ),
      true,
    ),
  },
  decorators: [routed('/features?period=all')],
} satisfies Meta<typeof FeaturesPage>;

export default meta;

type Story = StoryObj<typeof meta>;

const NO_SESSION = 'No session yet';

function rowOf(canvasElement: HTMLElement, title: RegExp): HTMLElement {
  const row = within(canvasElement).getByRole('rowheader', {
    name: titled(title),
  }).parentElement;
  if (row === null) throw new Error(`No row ${title.source}`);
  return row;
}

function cellsOf(row: HTMLElement): string[] {
  return within(row)
    .getAllByRole('cell')
    .map((cell) => cell.textContent);
}

function groupHeaders(canvasElement: HTMLElement): string[] {
  return groupToggleTexts(canvasElement);
}

function stages(canvasElement: HTMLElement) {
  return within(within(canvasElement).getByRole('group', { name: 'Stages' }));
}

function listOf(rows: Parameters<typeof featureList>[0]): LoadFeatures {
  return () => Promise.resolve(featuresResponse(featureList(rows, null)));
}

export const WithAndWithoutSessions: Story = {
  decorators: [withGroupFolds(ENDED_GROUPS_OPEN)],
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findByRole('rowheader', { name: /^Legacy export/ });
    await expect(
      canvas.getByText(
        '15 issues · 3 merged, 2 without a person · 4.7M tokens per merged issue',
      ),
    ).toBeVisible();
    await expect(groupHeaders(canvasElement)).toEqual([
      'In review2',
      'Working2',
      'Backlog3',
      'Merged4',
      'Closed2',
      'Unknown2',
    ]);
    await expect(
      stages(canvasElement).getByRole('button', { name: /^Merged/ }),
    ).toHaveTextContent(/^Merged4/);
    for (const [title, lastAt] of [
      [/^Legacy export/, closedWithoutCall.allTime.lastAt],
      [/^Old API client/, mergedWithoutCall.allTime.lastAt],
    ] as const) {
      const row = rowOf(canvasElement, title);
      const [split, rounds, serenity, last] = cellsOf(row);
      await expect(last).toMatch(/^\d{1,2} Nov, \d{2}:\d{2}$/);
      await expect(within(row).getByText(last ?? '')).toHaveAttribute(
        'datetime',
        lastAt,
      );
      await expect([split, rounds, serenity]).toEqual(['—', '—', '—']);
      await expect(within(row).queryByText(NO_SESSION)).toBeNull();
    }
    await expect(canvas.getAllByText(NO_SESSION)).toHaveLength(1);
    await expect(rowHeaders(canvasElement).slice(-2)).toEqual([
      'No work item',
      'Total',
    ]);
  },
};

export const NoSessionYet: Story = {
  args: { loadFeatures: featuresLoaderOf([featureWithoutSession], true) },
  parameters: {
    entry: `/features?period=all&project=${encodeURIComponent(APP)}`,
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const note = await canvas.findByText(NO_SESSION);
    const header = canvas.getByRole('rowheader', { name: /^Crash on save/ });
    await expect(header).toContainElement(note);
    const link = within(header).getByRole('link');
    await expect(link).toHaveTextContent('Crash on save (#71)');
    await expect(link).not.toContainElement(note);
    await expect(header.lastElementChild).toBe(note);
    await expect(note).toHaveClass('fd-issue-no-session');
    await expect(cellsOf(rowOf(canvasElement, /^Crash on save/)).at(-2)).toBe(
      '—',
    );
  },
};

export const ReadyWithoutSessions: Story = {
  args: {
    loadFeatures: featuresLoaderOf([
      ...workedElsewhere,
      ...readyWithoutSession,
    ]),
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findByRole('rowheader', { name: /^Search box/ });
    await expect(groupHeaders(canvasElement)).toContain('Ready1');
    await expect(groupHeaders(canvasElement)).toContain('Backlog2');
    const ready = rowHeaders(canvasElement).filter((name) =>
      name.endsWith(NO_SESSION),
    );
    await expect(ready).toEqual([
      `Search box (#72)${NO_SESSION}`,
      `Team avatars (#74)${NO_SESSION}`,
      `Batch upload (#73)${NO_SESSION}`,
    ]);
    await expect(
      stages(canvasElement).getByRole('button', { name: /^Ready/ }),
    ).toHaveTextContent(/^Ready1/);
    await expect(
      stages(canvasElement).getByRole('button', { name: /^Backlog/ }),
    ).toHaveTextContent(/^Backlog2/);
  },
};

const quiet = [
  closedWithoutCall,
  mergedWithoutCall,
  withoutCall(found(APP, 75, 'Inline help'), 'ready'),
];

export const NoCallInPeriod: Story = {
  args: { loadFeatures: listOf(quiet) },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findByRole('rowheader', { name: /^Inline help/ });
    await expect(canvas.getByText('3 issues')).toBeVisible();
    await expect(canvas.queryByText('No activity in this period.')).toBeNull();
    await expect(canvas.getByRole('group', { name: 'Stages' })).toBeVisible();
    await expect(groupHeaders(canvasElement)).toEqual([
      'Ready1',
      'Merged1',
      'Closed1',
    ]);
    await expect(rowHeaders(canvasElement)).not.toContain('No work item');
    const total = rowOf(canvasElement, /^Total$/);
    const [sessions, tokens] = cellsOf(total).filter((text) => text !== '');
    await expect(sessions).toBe('0 sessions');
    await expect(tokens).toMatch(/^0Cost.* tokens$/);
  },
};
