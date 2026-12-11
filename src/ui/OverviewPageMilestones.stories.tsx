import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import { chooseOption, optionTexts } from './components/select-test.ts';
import { featuresLoaderOf } from './feature-fixtures.ts';
import { milestoneLoaderOf } from './milestone-fixtures.ts';
import { OverviewPage } from './OverviewPage.tsx';
import { bugBoardFeatures } from './overview-fixtures.ts';
import {
  address,
  column,
  headlineLoaded,
  overviewArgs,
  overviewRouter,
  title,
} from './overview-story.ts';

const meta = {
  title: 'OverviewPage/Milestones',
  component: OverviewPage,
  args: { ...overviewArgs, loadFeatures: milestoneLoaderOf() },
  decorators: [overviewRouter],
} satisfies Meta<typeof OverviewPage>;

export default meta;

type Story = StoryObj<typeof meta>;

async function board(canvasElement: HTMLElement): Promise<HTMLElement> {
  return within(canvasElement).findByRole('region', { name: 'Board' });
}

async function milestoneSelect(
  canvasElement: HTMLElement,
): Promise<HTMLElement> {
  return within(await board(canvasElement)).findByRole('combobox', {
    name: 'Milestone',
  });
}

function cardTitles(canvasElement: HTMLElement): string[] {
  return [...canvasElement.querySelectorAll('.fd-overview-board article a')]
    .map((link) => link.textContent)
    .sort();
}

export const FilteredBoard: Story = {
  play: async ({ canvasElement }) => {
    await headlineLoaded(canvasElement);
    const select = await milestoneSelect(canvasElement);
    const filters = select.closest('.fd-overview-board-filters');
    await expect(
      filters?.firstElementChild?.querySelector('[role="group"]'),
    ).toHaveAttribute('aria-label', 'Kind');
    await expect(select).toHaveTextContent('All milestones');
    await chooseOption(select, '2.1 (4)');
    await expect(address(canvasElement)).toHaveTextContent(
      '/?period=7d&milestone=2.1',
    );
    await waitFor(async () =>
      expect(cardTitles(canvasElement)).toEqual([
        '#52 Export button',
        '#57 Dark mode',
        '#61 Bulk import',
        '#63 Audit log',
      ]),
    );
    await expect(
      within(column(canvasElement, 'Merged')).getByRole('heading', {
        level: 2,
      }),
    ).toHaveTextContent(/^Merged\s*1$/);
    const kinds = within(
      within(await board(canvasElement)).getByRole('group', { name: 'Kind' }),
    );
    await expect(kinds.getByRole('button', { name: 'Bugs 3' })).toBeVisible();
    await expect(await title(canvasElement)).toHaveTextContent(
      /^24 issues merged for/,
    );
    await userEvent.click(kinds.getByRole('button', { name: 'Bugs 3' }));
    await expect(address(canvasElement)).toHaveTextContent(
      '/?period=7d&milestone=2.1&kind=bug',
    );
    await userEvent.click(
      within(canvasElement).getByRole('button', { name: 'Last 30 days' }),
    );
    await expect(address(canvasElement)).toHaveTextContent(
      '/?period=30d&kind=bug&milestone=2.1',
    );
  },
};

export const BugsOfAMilestone: Story = {
  parameters: { entry: '/?period=7d&kind=bug&milestone=2.0' },
  play: async ({ canvasElement }) => {
    const select = await milestoneSelect(canvasElement);
    await expect(select).toHaveTextContent('2.0 (3) · closed');
    await waitFor(async () =>
      expect(cardTitles(canvasElement)).toEqual([
        '#30 Search filters',
        '#31 Keyboard shortcuts',
        '#48 Session list',
      ]),
    );
  },
};

export const EmptyMilestone: Story = {
  parameters: { entry: '/?period=7d&kind=bug&milestone=3.0' },
  play: async ({ canvasElement }) => {
    const area = within(await board(canvasElement));
    await area.findByText('No issue in this milestone.');
    await expect(area.queryByText('No bug in this period.')).toBeNull();
    await expect(await milestoneSelect(canvasElement)).toHaveTextContent(
      '3.0 (0)',
    );
  },
};

export const MilestoneOnlyInTheUrl: Story = {
  parameters: { entry: '/?period=7d&milestone=4.0' },
  args: { loadFeatures: milestoneLoaderOf(undefined, []) },
  play: async ({ canvasElement }) => {
    const area = within(await board(canvasElement));
    await area.findByText('No issue in this milestone.');
    const select = await milestoneSelect(canvasElement);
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
    const area = within(await board(canvasElement));
    await area.findByRole('group', { name: 'Kind' });
    await expect(
      area.queryByRole('combobox', { name: 'Milestone' }),
    ).toBeNull();
  },
};
