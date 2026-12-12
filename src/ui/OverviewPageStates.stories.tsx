import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import { OverviewPage } from './OverviewPage.tsx';
import { fixedLoader, unreachableResponse } from './fixtures.ts';
import {
  UNREACHABLE,
  UNREACHABLE_TEXT,
  address,
  headlineLoaded,
  overviewArgs,
  overviewRouter,
  headerCard,
  pending,
  section,
  stagePanel,
} from './overview-story.ts';
import { pendingWaiting, unreachableWaiting } from './waiting-fixtures.ts';

const meta = {
  component: OverviewPage,
  args: overviewArgs,
  decorators: [overviewRouter],
} satisfies Meta<typeof OverviewPage>;

export default meta;

type Story = StoryObj<typeof meta>;

async function expectPanelsLoading(canvasElement: HTMLElement): Promise<void> {
  const health = section(canvasElement, /^Health$/);
  await expect(
    within(health).getByRole('status', { name: 'Loading' }),
  ).toBeVisible();
  await expect(health.querySelectorAll('.fd-stat-meter')).toHaveLength(2);
  await expect(health.querySelectorAll('.fd-skeleton-card')).toHaveLength(1);
  const needs = section(canvasElement, /^Your move$/);
  await expect(needs.querySelectorAll('.fd-skeleton-card')).toHaveLength(3);
  const panels = needs.parentElement;
  await expect(panels).toHaveClass('fd-overview-panels');
  await expect(panels?.lastElementChild).toBe(health);
}

export const Loading: Story = {
  args: {
    loadOverview: pending,
    loadFeatures: pending,
    loadRoles: pending,
    loadAutonomy: pending,
    loadQuality: pending,
    loadFlow: pending,
    loadWaiting: pendingWaiting,
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(
      canvas.getByRole('heading', { level: 1, name: 'Overview' }),
    ).toBeVisible();
    await expect(canvas.queryByText('Loading…')).not.toBeInTheDocument();
    await expect(
      canvasElement.querySelector('.fd-page-summary[aria-hidden="true"]'),
    ).not.toBeNull();
    await expectPanelsLoading(canvasElement);
    const header = headerCard(canvasElement);
    await expect(
      header.querySelectorAll('.fd-stage-picker-shape'),
    ).toHaveLength(5);
    await expect(
      within(header).queryByRole('group', { name: 'Issues by stage' }),
    ).toBeNull();
    const panel = stagePanel(canvasElement);
    await expect(
      within(panel).getByRole('heading', { level: 2, name: 'Ready' }),
    ).toBeVisible();
    await expect(
      within(panel).getByText('The factory can take these now'),
    ).toBeVisible();
    await expect(
      within(panel).queryByRole('group', { name: 'Kind' }),
    ).toBeNull();
    await expect(
      panel.querySelectorAll('.fd-overview-stage-skeleton-row'),
    ).toHaveLength(3);
  },
};

export const LoadingWorking: Story = {
  name: 'Loading, Working chosen',
  args: { loadFeatures: pending },
  parameters: { entry: '/?period=7d&stage=working' },
  play: async ({ canvasElement }) => {
    const panel = stagePanel(canvasElement);
    await expect(
      within(panel).getByRole('heading', { level: 2, name: 'Working' }),
    ).toBeVisible();
    await expect(
      panel.querySelector('.fd-overview-stage-hint .fd-skeleton-text'),
    ).not.toBeNull();
  },
};

export const FeaturesLoading: Story = {
  args: { loadFeatures: pending },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await headlineLoaded(canvasElement);
    await expect(
      within(stagePanel(canvasElement)).getByRole('status', {
        name: 'Loading',
      }),
    ).toBeVisible();
    await canvas.findByText('Merged without a person');
  },
};

export const DatabaseUnreachable: Story = {
  args: {
    loadOverview: fixedLoader(() => unreachableResponse),
    loadFeatures: () => Promise.resolve(UNREACHABLE),
    loadRoles: () => Promise.resolve(UNREACHABLE),
    loadAutonomy: () => Promise.resolve(UNREACHABLE),
    loadQuality: () => Promise.resolve(UNREACHABLE),
    loadFlow: () => Promise.resolve(UNREACHABLE),
    loadWaiting: unreachableWaiting,
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await waitFor(() =>
      expect(canvas.getAllByText(UNREACHABLE_TEXT)).toHaveLength(4),
    );
    await userEvent.click(canvas.getByRole('button', { name: 'All time' }));
    await expect(address(canvasElement)).toHaveTextContent('/?period=all');
  },
};

export const HealthUnreachable: Story = {
  args: { loadQuality: () => Promise.resolve(UNREACHABLE) },
  parameters: { entry: '/?period=7d&stage=in-review' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findByRole('link', { name: '#61 Bulk import' });
    await headlineLoaded(canvasElement);
    const health = section(canvasElement, /^Health$/);
    await expect(within(health).getByText(UNREACHABLE_TEXT)).toBeVisible();
    await expect(
      canvas.getByRole('heading', { name: /^Your move · \d+$/ }),
    ).toBeVisible();
  },
};

export const OverviewUnreachable: Story = {
  args: { loadOverview: fixedLoader(() => unreachableResponse) },
  parameters: { entry: '/?period=7d&stage=in-review' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findByRole('link', { name: '#61 Bulk import' });
    await expect(
      canvas.getByRole('heading', { level: 1, name: 'Overview' }),
    ).toBeVisible();
    await expect(canvas.getAllByText(UNREACHABLE_TEXT)).toHaveLength(1);
  },
};

export const FeaturesUnreachable: Story = {
  args: { loadFeatures: () => Promise.resolve(UNREACHABLE) },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await headlineLoaded(canvasElement);
    const header = headerCard(canvasElement);
    await waitFor(() =>
      expect(within(header).getByText(UNREACHABLE_TEXT)).toBeVisible(),
    );
    await expect(within(header).getAllByText(UNREACHABLE_TEXT)).toHaveLength(1);
    await expect(
      canvas.queryByRole('group', { name: 'Issues by stage' }),
    ).toBeNull();
    await expect(header.querySelector('.fd-overview-stage')).toBeNull();
    await expect(header.querySelector('.fd-skeleton')).toBeNull();
  },
};
