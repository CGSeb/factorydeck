import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import { chooseOption, optionTexts } from './components/select-test.ts';
import {
  featureList,
  featuresLoaderOf,
  featuresResponse,
} from './feature-fixtures.ts';
import type { LoadFeatures } from './features-api.ts';
import { FeaturesPage } from './FeaturesPage.tsx';
import {
  ENDED_GROUPS_OPEN,
  address,
  ready,
  routed,
  rowHeaders,
  withGroupFolds,
} from './features-story.ts';
import { milestoneLoaderOf } from './milestone-fixtures.ts';
import { bugBoardFeatures } from './overview-fixtures.ts';
import { MILESTONE_KEY } from './selection-store.ts';
import { titled } from './row-title.ts';

const meta = {
  title: 'FeaturesPage/Milestones',
  component: FeaturesPage,
  args: { loadFeatures: milestoneLoaderOf() },
  decorators: [routed('/features?period=all')],
} satisfies Meta<typeof FeaturesPage>;

export default meta;

type Story = StoryObj<typeof meta>;

function milestoneSelect(canvasElement: HTMLElement): HTMLElement {
  return within(canvasElement).getByRole('combobox', { name: 'Milestone' });
}

const MILESTONE_ROWS = [
  'Audit log (#63) Bug',
  'Bulk import (#61)',
  'Dark mode (#57) Bug',
  'Export button (#52) Bug',
];

async function chooseMilestone(canvasElement: HTMLElement): Promise<void> {
  const select = milestoneSelect(canvasElement);
  const filters = select.closest('.fd-features-filters');
  await expect(filters?.children[1]).toContainElement(select);
  await expect(await optionTexts(select)).toEqual([
    'All milestones',
    '2.1 (4)',
    '3.0 (0)',
    '2.0 (4) · closed',
    'No milestone',
  ]);
  await chooseOption(select, '2.1 (4)');
  await expect(address(canvasElement)).toHaveTextContent(
    /^\/features\?period=all&milestone=2\.1$/,
  );
  await waitFor(async () =>
    expect([...rowHeaders(canvasElement)].sort()).toEqual(MILESTONE_ROWS),
  );
}

async function checkFilteredList(canvasElement: HTMLElement): Promise<void> {
  const canvas = within(canvasElement);
  await expect(canvas.getByText(/^4 issues · 1 merged/)).toBeVisible();
  const kinds = within(canvas.getByRole('group', { name: 'Kind' }));
  await expect(kinds.getByRole('button', { name: 'Bugs 3' })).toBeVisible();
  await expect(kinds.getByRole('button', { name: 'Features 1' })).toBeVisible();
  const stages = within(canvas.getByRole('group', { name: 'Stages' }));
  await expect(
    stages.getByRole('button', { name: /^Merged/ }),
  ).toHaveTextContent(/^Merged1/);
  await expect(
    canvas.queryByRole('rowheader', { name: titled('Total') }),
  ).toBeNull();
  await expect(
    canvas.queryByRole('rowheader', { name: titled('No work item') }),
  ).toBeNull();
}

async function changeOtherFilters(canvasElement: HTMLElement): Promise<void> {
  const canvas = within(canvasElement);
  const kinds = within(canvas.getByRole('group', { name: 'Kind' }));
  await userEvent.click(kinds.getByRole('button', { name: 'Bugs 3' }));
  await expect(address(canvasElement)).toHaveTextContent(
    '/features?period=all&milestone=2.1&kind=bug',
  );
  const stages = within(canvas.getByRole('group', { name: 'Stages' }));
  await userEvent.click(stages.getByRole('button', { name: /^Working/ }));
  await expect(address(canvasElement)).toHaveTextContent(
    '/features?period=all&milestone=2.1&kind=bug&stage=working',
  );
  await userEvent.click(canvas.getByRole('button', { name: 'Last 30 days' }));
  await expect(address(canvasElement)).toHaveTextContent(
    '/features?period=30d&milestone=2.1&kind=bug&stage=working',
  );
}

export const FilteredList: Story = {
  decorators: [withGroupFolds(ENDED_GROUPS_OPEN)],
  play: async ({ canvasElement }) => {
    await ready(canvasElement);
    await chooseMilestone(canvasElement);
    await checkFilteredList(canvasElement);
    await changeOtherFilters(canvasElement);
    await chooseOption(milestoneSelect(canvasElement), 'All milestones');
    await expect(address(canvasElement)).toHaveTextContent(
      /^\/features\?period=30d&kind=bug&stage=working$/,
    );
  },
};

export const NoMilestoneChosen: Story = {
  parameters: { entry: '/features?period=all&milestone=none' },
  play: async ({ canvasElement }) => {
    await within(canvasElement).findByRole('rowheader', {
      name: titled('Retry policy (#60)'),
    });
    await expect(rowHeaders(canvasElement)).not.toContain('Bulk import (#61)');
    await expect(milestoneSelect(canvasElement)).toHaveTextContent(
      'No milestone',
    );
    await expect(rowHeaders(canvasElement)).toContain('Retry policy (#60)');
    await expect(rowHeaders(canvasElement)).not.toContain(
      'Session list (#48) Bug',
    );
  },
};

export const EmptyMilestone: Story = {
  parameters: { entry: '/features?period=all&kind=bug&milestone=3.0' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findByText('No issue in this milestone.');
    await expect(canvas.queryByText('No bug in this period.')).toBeNull();
    await expect(canvas.queryByRole('table')).toBeNull();
    await expect(milestoneSelect(canvasElement)).toHaveTextContent('3.0 (0)');
    await expect(canvas.getByText('0 issues')).toBeVisible();
  },
};

function idleLoader(): LoadFeatures {
  return () =>
    Promise.resolve(
      featuresResponse({
        ...featureList([], null, { bugTickets: true }),
        milestones: [
          { title: '2.1', state: 'open', dueOn: '2026-02-15', issues: 0 },
        ],
      }),
    );
}

export const EmptyMilestoneInAnIdlePeriod: Story = {
  parameters: { entry: '/features?period=today&milestone=2.1' },
  args: { loadFeatures: idleLoader() },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findByText('No issue in this milestone.');
    await expect(canvas.queryByText('No activity in this period.')).toBeNull();
    await expect(milestoneSelect(canvasElement)).toHaveTextContent('2.1 (0)');
  },
};

export const IdlePeriodWithoutMilestone: Story = {
  parameters: { entry: '/features?period=today' },
  args: { loadFeatures: idleLoader() },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findByText('No activity in this period.');
    await expect(
      canvas.queryByRole('combobox', { name: 'Milestone' }),
    ).toBeNull();
  },
};

export const NoIssueInTheStage: Story = {
  parameters: {
    entry: '/features?period=all&kind=bug&milestone=2.1&stage=in-review',
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findByText('No issue in this stage.');
    await expect(canvas.queryByText('No issue in this milestone.')).toBeNull();
  },
};

export const MilestoneOnlyInTheUrl: Story = {
  parameters: { entry: '/features?period=all&milestone=4.0' },
  args: { loadFeatures: milestoneLoaderOf(undefined, []) },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findByText('No issue in this milestone.');
    const select = milestoneSelect(canvasElement);
    await expect(select).toHaveTextContent('4.0 (0)');
    await expect(await optionTexts(select)).toEqual([
      '4.0 (0)',
      'All milestones',
      'No milestone',
    ]);
  },
};

export const WithoutMilestones: Story = {
  args: { loadFeatures: featuresLoaderOf(bugBoardFeatures, true) },
  play: async ({ canvasElement }) => {
    await ready(canvasElement);
    await expect(
      within(canvasElement).queryByRole('combobox', { name: 'Milestone' }),
    ).toBeNull();
  },
};

function slowMilestoneLoader(): LoadFeatures {
  const load = milestoneLoaderOf();
  return (filters, kind, milestone) =>
    milestone === '2.1'
      ? new Promise(() => undefined)
      : load(filters, kind, milestone);
}

export const FilterWhileReloading: Story = {
  args: { loadFeatures: slowMilestoneLoader() },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await ready(canvasElement);
    await chooseOption(milestoneSelect(canvasElement), '2.1 (4)');
    await expect(address(canvasElement)).toHaveTextContent('milestone=2.1');
    const select = milestoneSelect(canvasElement);
    await expect(select).toHaveTextContent('2.1 (4)');
    await expect(await optionTexts(select)).toHaveLength(5);
    await expect(
      canvas.getByRole('rowheader', { name: titled('Retry policy (#60)') }),
    ).toBeVisible();
  },
};

export const MilestoneRestoredFromTheStore: Story = {
  decorators: [withGroupFolds(ENDED_GROUPS_OPEN)],
  parameters: { stored: { [MILESTONE_KEY]: '2.1' } },
  play: async ({ canvasElement }) => {
    await waitFor(async () =>
      expect([...rowHeaders(canvasElement)].sort()).toEqual(MILESTONE_ROWS),
    );
    await expect(address(canvasElement)).toHaveTextContent(
      /^\/features\?period=all&milestone=2\.1$/,
    );
    await expect(milestoneSelect(canvasElement)).toHaveTextContent('2.1 (4)');
    await chooseOption(milestoneSelect(canvasElement), 'All milestones');
    await expect(address(canvasElement)).toHaveTextContent(
      /^\/features\?period=all$/,
    );
    await expect(window.localStorage.getItem(MILESTONE_KEY)).toBeNull();
  },
};

export const UnknownMilestoneRestoredFromTheStore: Story = {
  parameters: { stored: { [MILESTONE_KEY]: '4.0' } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findByText('No issue in this milestone.');
    await expect(address(canvasElement)).toHaveTextContent(
      /^\/features\?period=all&milestone=4\.0$/,
    );
    await expect(await optionTexts(milestoneSelect(canvasElement))).toEqual([
      '4.0 (0)',
      'All milestones',
      '2.1 (4)',
      '3.0 (0)',
      '2.0 (4) · closed',
      'No milestone',
    ]);
  },
};
