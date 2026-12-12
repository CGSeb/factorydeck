import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import { OverviewPage } from './OverviewPage.tsx';
import { APP, featuresLoaderOf } from './feature-fixtures.ts';
import {
  emptyOverview,
  fixedLoader,
  okResponse,
  weekOverview,
} from './fixtures.ts';
import { flowIssues, flowLoaderOf, flowOf } from './flow-fixtures.ts';
import { idleBoardFeatures, unmergedFeatures } from './overview-fixtures.ts';
import {
  address,
  findStrip,
  overviewArgs,
  overviewRouter,
  section,
  showStage,
  stageButton,
  stagePanel,
  title,
} from './overview-story.ts';
import { rolesLoader } from './role-fixtures.ts';
import { autonomyLoaderOf, autonomyOf, noCounts } from './stats-fixtures.ts';
import { noWaiting, waitingLoaderOf } from './waiting-fixtures.ts';

const meta = {
  component: OverviewPage,
  args: overviewArgs,
  decorators: [overviewRouter],
} satisfies Meta<typeof OverviewPage>;

export default meta;

type Story = StoryObj<typeof meta>;

export const AllProjects: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await waitFor(async () =>
      expect(await title(canvasElement)).toHaveTextContent(
        /^24 issues merged for 12\.5MCost.* tokens$/,
      ),
    );
    await canvas.findByText('1.2M tokens per merged issue · 14 sessions');
    await expect(
      canvas.queryByText(/merged without a person ·/),
    ).not.toBeInTheDocument();
    const health = section(canvasElement, /^Health$/);
    await within(health).findByText('Merged without a person');
    await expect(
      within(health).getByText('Right the first time'),
    ).toBeVisible();
    await expect(
      within(health).getByText(/^Merged per week, .+ to this week/),
    ).toBeVisible();
    await expect(
      within(health).getByRole('link', { name: 'Stats' }),
    ).toHaveAttribute('href', '/stats?period=7d');
    const needs = section(canvasElement, /^Your move · 5$/);
    await expect(needs.nextElementSibling).toBe(health);
    await expect(
      within(needs).getByRole('link', { name: '#58 Retry failed exports' }),
    ).toHaveAttribute(
      'href',
      `/features/58?project=${encodeURIComponent(APP)}&period=7d`,
    );
    await expect(
      canvas.queryByRole('heading', { name: 'Where the tokens went' }),
    ).toBeNull();
    await expect(canvas.queryByRole('link', { name: 'Roles' })).toBeNull();
  },
};

export const AllProjectsStages: Story = {
  name: 'All projects, stage by stage',
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const merged = await showStage(canvasElement, 'Merged');
    await expect(within(merged).getAllByRole('article')).toHaveLength(5);
    await expect(
      within(merged).getByRole('link', { name: 'All 7 merged issues' }),
    ).toHaveAttribute('href', '/features?period=7d&stage=merged');
    const backlog = await showStage(canvasElement, 'Backlog');
    await expect(within(backlog).getByText('Needs spec')).toBeVisible();
    const review = await showStage(canvasElement, 'In review');
    await expect(within(review).getByText('13 min ago')).toBeVisible();
    await userEvent.click(canvas.getByRole('button', { name: 'Today' }));
    await expect(address(canvasElement)).toHaveTextContent(
      '/?period=today&stage=in-review',
    );
  },
};

export const OneProject: Story = {
  parameters: {
    entry: `/?period=7d&project=${encodeURIComponent(APP)}&stage=in-review`,
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findByRole('link', { name: '#61 Bulk import' });
    await expect(canvas.queryByText('Example App')).toBeNull();
    await expect(canvas.queryByText('Retry policy')).toBeNull();
    await expect(
      canvas.queryByRole('link', { name: '#63 Audit log filters' }),
    ).toBeNull();
    await expect(
      within(section(canvasElement, /^Health$/)).getByRole('link', {
        name: 'Stats',
      }),
    ).toHaveAttribute(
      'href',
      `/stats?period=7d&project=${encodeURIComponent(APP)}`,
    );
    await userEvent.click(canvas.getByRole('button', { name: 'Last 30 days' }));
    await expect(address(canvasElement)).toHaveTextContent(
      `/?period=30d&project=${encodeURIComponent(APP)}&stage=in-review`,
    );
  },
};

export const NoMergedIssue: Story = {
  args: {
    loadOverview: fixedLoader(() =>
      okResponse({ ...weekOverview, merged: { feature: 0, bug: 0 } }),
    ),
    loadFeatures: featuresLoaderOf(unmergedFeatures),
    loadAutonomy: autonomyLoaderOf(autonomyOf({ current: noCounts })),
    loadFlow: flowLoaderOf(
      flowOf({ current: { ...flowOf().current, issues: [] } }),
    ),
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await waitFor(async () =>
      expect(await title(canvasElement)).toHaveTextContent(
        /^No issue merged · 12\.5MCost.* tokens$/,
      ),
    );
    await canvas.findByText('14 sessions');
    const merged = await showStage(canvasElement, 'Merged');
    await expect(
      within(merged).getByText('No issue in Merged in this period.'),
    ).toBeVisible();
    await expect(stageButton(canvasElement, 'Merged')).toHaveAccessibleName(
      'Merged, 0 issues',
    );
  },
};

export const FewMergedWithAgentWork: Story = {
  name: 'Few merged issues with agent work',
  args: {
    loadFlow: flowLoaderOf(
      flowOf({
        current: {
          ...flowOf().current,
          issues: flowIssues([
            [20, 10, 1_000_000],
            [30, 12, 1_200_000],
            [40, 14, null],
          ]),
        },
      }),
    ),
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findByText('14 sessions');
    await expect(canvas.queryByText(/tokens per merged issue/)).toBeNull();
  },
};

export const NoIssueInPeriod: Story = {
  args: {
    loadOverview: fixedLoader(() =>
      okResponse({ ...emptyOverview, merged: { feature: 2, bug: 0 } }),
    ),
    loadFeatures: featuresLoaderOf([]),
    loadRoles: rolesLoader([]),
    loadAutonomy: autonomyLoaderOf(
      autonomyOf({
        current: { ...noCounts, merged: 2, mergedWithoutPerson: 2 },
      }),
    ),
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await findStrip(canvasElement);
    const board = stagePanel(canvasElement);
    await within(board).findByText('No issue to show in this period.');
    await expect(
      within(board).queryByText('No issue in Ready in this period.'),
    ).toBeNull();
    for (const name of ['Backlog', 'Ready', 'Working', 'In review', 'Merged']) {
      await expect(stageButton(canvasElement, name)).toHaveAccessibleName(
        `${name}, 0 issues`,
      );
    }
    await expect(canvas.queryByText('No activity in this period.')).toBeNull();
    await waitFor(async () =>
      expect(await title(canvasElement)).toHaveTextContent(
        /^2 issues merged for 0Cost.* tokens$/,
      ),
    );
    await expect(
      canvas.queryByRole('button', { name: 'Where the tokens went' }),
    ).toBeNull();
    await expect(within(board).queryByRole('article')).toBeNull();
    const health = section(canvasElement, /^Health$/);
    await expect(
      within(health).getAllByText('Not enough data').length,
    ).toBeGreaterThan(0);
    await expect(
      canvas.getByRole('heading', { name: /^Your move · \d+$/ }),
    ).toBeVisible();
  },
};

export const OpenIssuesWithoutCall: Story = {
  name: 'Open issues without a call in the period',
  args: {
    loadOverview: fixedLoader(() =>
      okResponse({ ...emptyOverview, merged: { feature: 0, bug: 0 } }),
    ),
    loadFeatures: featuresLoaderOf(idleBoardFeatures),
    loadRoles: rolesLoader([]),
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const ready = await showStage(canvasElement, 'Ready');
    await expect(within(ready).getAllByText('No session yet')).toHaveLength(1);
    const backlog = await showStage(canvasElement, 'Backlog');
    await expect(within(backlog).getAllByText('No session yet')).toHaveLength(
      1,
    );
    const working = await showStage(canvasElement, 'Working');
    await expect(within(working).getByText(/^2 sessions ·/)).toBeVisible();
    await expect(canvas.queryByText('No activity in this period.')).toBeNull();
  },
};

export const NobodyWaiting: Story = {
  name: 'Nobody waiting',
  args: { loadWaiting: waitingLoaderOf(noWaiting) },
  parameters: { entry: '/?period=7d&stage=in-review' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findByRole('link', { name: '#61 Bulk import' });
    await canvas.findByText('Merged without a person');
    await expect(
      canvas.queryByRole('heading', { name: /^Your move/ }),
    ).toBeNull();
    const health = section(canvasElement, /^Health$/);
    await expect(health.parentElement).toHaveClass('fd-overview-panels');
    await expect(health.parentElement?.children).toHaveLength(1);
  },
};

export const At1024: Story = {
  decorators: [
    (Story) => (
      <div style={{ maxWidth: 1024 }}>
        <Story />
      </div>
    ),
  ],
  play: async ({ canvasElement }) => {
    await findStrip(canvasElement);
  },
};
