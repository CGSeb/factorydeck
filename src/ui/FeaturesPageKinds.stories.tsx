import type { Decorator, Meta, StoryObj } from '@storybook/react-vite';
import { type ReactElement, Fragment, createElement } from 'react';
import { useNavigationType } from 'react-router';
import { expect, waitFor, within } from 'storybook/test';
import type { ListKind } from '../git-host/kind.ts';
import { boardFeatures } from './feature-board-fixtures.ts';
import { featuresLoaderOf } from './feature-fixtures.ts';
import type { LoadFeatures } from './features-api.ts';
import { FeaturesPage } from './FeaturesPage.tsx';
import { address, ready, routed, rowHeaders } from './features-story.ts';
import { bugBoardFeatures } from './overview-fixtures.ts';
import { titled } from './row-title.ts';

const meta = {
  title: 'FeaturesPage/Kinds',
  component: FeaturesPage,
  args: { loadFeatures: featuresLoaderOf(bugBoardFeatures, true) },
  decorators: [routed('/features?period=all')],
} satisfies Meta<typeof FeaturesPage>;

export default meta;

type Story = StoryObj<typeof meta>;

function cellsOf(canvasElement: HTMLElement, header: string): string[] {
  const row = within(canvasElement).getByRole('rowheader', {
    name: titled(header),
  }).parentElement;
  if (row === null) throw new Error(`No row ${header}`);
  return within(row)
    .getAllByRole('cell')
    .map((cell) => cell.textContent);
}

function stageButton(canvasElement: HTMLElement, name: RegExp): HTMLElement {
  return within(
    within(canvasElement).getByRole('group', { name: 'Stages' }),
  ).getByRole('button', { name });
}

const askedKinds: (ListKind | null | undefined)[] = [];

function recordingLoader(load: LoadFeatures): LoadFeatures {
  return (filters, kind, milestone) => {
    askedKinds.push(kind);
    return load(filters, kind, milestone);
  };
}

function NavigationType(): ReactElement {
  return createElement(
    'output',
    { 'aria-label': 'Navigation' },
    useNavigationType(),
  );
}

const withNavigationType: Decorator = (Story) =>
  createElement(
    Fragment,
    null,
    createElement(Story),
    createElement(NavigationType),
  );

export const WithBugTickets: Story = {
  args: {
    loadFeatures: recordingLoader(featuresLoaderOf(bugBoardFeatures, true)),
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await ready(canvasElement);
    await expect(canvas.queryByRole('group', { name: 'Kind' })).toBeNull();
    await expect(
      canvas.getByText(/^8 issues · 1 merged, 1 without a person/),
    ).toBeVisible();
    await expect(
      rowHeaders(canvasElement).filter((name) => name.endsWith(' Bug')),
    ).toEqual([]);
    await expect(canvas.queryByText('Bug')).toBeNull();
    await expect(stageButton(canvasElement, /^Merged/)).toHaveTextContent(
      /^Merged1/,
    );
    await expect(stageButton(canvasElement, /^In review/)).toHaveTextContent(
      /^In review2/,
    );
    await expect(cellsOf(canvasElement, 'No work item')).toEqual([
      '2 sessions',
      expect.stringMatching(/^900\.0K.* tokens$/),
    ]);
    await expect(cellsOf(canvasElement, 'Total')).toEqual([
      '16 sessions',
      expect.stringMatching(/^15\.3M.* tokens$/),
    ]);
    const sort = canvas.getByRole('combobox', { name: 'Sort by' });
    const filters = sort.closest('.fd-features-filters');
    await expect(filters?.children).toHaveLength(1);
    await expect(askedKinds).not.toContain(null);
    await expect(askedKinds).toContain('not-bug');
  },
};

export const WithoutBugTickets: Story = {
  args: { loadFeatures: featuresLoaderOf(boardFeatures) },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await ready(canvasElement);
    await expect(canvas.queryByRole('group', { name: 'Kind' })).toBeNull();
    await expect(canvas.getByText(/^12 issues · 3 merged/)).toBeVisible();
    await expect(cellsOf(canvasElement, 'Total')).toEqual([
      '26 sessions',
      expect.stringMatching(/^27\.6M.* tokens$/),
    ]);
  },
};

export const OnlyBugWorkInPeriod: Story = {
  args: {
    loadFeatures: featuresLoaderOf(
      bugBoardFeatures.filter((row) => row.kind === 'bug'),
      true,
    ),
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findByRole('rowheader', { name: titled('Total') });
    await expect(canvas.getByText('0 issues')).toBeVisible();
    await expect(stageButton(canvasElement, /^Merged/)).toHaveTextContent(
      /^Merged0/,
    );
    await expect(cellsOf(canvasElement, 'No work item')).toEqual([
      '2 sessions',
      expect.stringMatching(/^900\.0K.* tokens$/),
    ]);
    await expect(cellsOf(canvasElement, 'Total')).toEqual([
      '2 sessions',
      expect.stringMatching(/^900\.0K.* tokens$/),
    ]);
    for (const text of [
      'No activity in this period.',
      'No bug in this period.',
      'No feature in this period.',
    ]) {
      await expect(canvas.queryByText(text)).toBeNull();
    }
  },
};

export const KindRemovedFromTheAddress: Story = {
  decorators: [withNavigationType],
  parameters: {
    entry: '/features?period=30d&kind=bug&sort=number&kind=&kind=feature',
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await waitFor(async () =>
      expect(address(canvasElement)).toHaveTextContent(
        /^\/features\?period=30d&sort=number$/,
      ),
    );
    await expect(
      canvas.getByRole('status', { name: 'Navigation' }),
    ).toHaveTextContent('REPLACE');
    await ready(canvasElement);
    await expect(canvas.queryByRole('group', { name: 'Kind' })).toBeNull();
    await expect(rowHeaders(canvasElement)).not.toContain(
      'Dark mode (#57) Bug',
    );
  },
};
