import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, within } from 'storybook/test';
import {
  CLI_COLUMNS,
  PROJECTS_COLUMNS,
  SettingsSkeleton,
  SummarySkeleton,
  TEAM_COLUMNS,
  TRACKERS_COLUMNS,
  TableCardSkeleton,
} from './PageSkeletons.tsx';
import type { SkeletonColumn } from './components/Skeleton.tsx';

const meta = {
  component: TableCardSkeleton,
  args: { columns: TEAM_COLUMNS },
} satisfies Meta<typeof TableCardSkeleton>;

export default meta;

type Story = StoryObj<typeof meta>;

function tableSkeleton(columns: readonly SkeletonColumn[]): Partial<Story> {
  return {
    args: { columns },
    play: async ({ canvasElement }) => {
      await expect(
        within(canvasElement).getByRole('status', { name: 'Loading' }),
      ).toBeVisible();
      await expect(
        [
          ...canvasElement.querySelectorAll(
            '.fd-skeleton-table-head > .fd-skeleton-table-cell',
          ),
        ].map((cell) => cell.textContent),
      ).toEqual(columns.map(({ label }) => label));
      await expect(
        canvasElement.querySelectorAll('.fd-skeleton-table-row'),
      ).toHaveLength(3);
    },
  };
}

export const Team: Story = tableSkeleton(TEAM_COLUMNS);

export const Projects: Story = tableSkeleton(PROJECTS_COLUMNS);

export const Trackers: Story = tableSkeleton(TRACKERS_COLUMNS);

export const CliConnections: Story = tableSkeleton(CLI_COLUMNS);

export const ProjectSettings: Story = {
  render: () => <SettingsSkeleton />,
  play: async ({ canvasElement }) => {
    await expect(
      within(canvasElement).getByRole('status', { name: 'Loading' }),
    ).toBeVisible();
    await expect(
      canvasElement.querySelector('.fd-panel-heading'),
    ).toHaveTextContent('General');
    await expect(
      canvasElement.querySelectorAll('.fd-settings-skeleton-field'),
    ).toHaveLength(2);
  },
};

export const Summary: Story = {
  render: () => (
    <div className="fd-page-header-text">
      <h1 className="fd-page-title">Team</h1>
      <p className="fd-page-summary">
        <SummarySkeleton />
      </p>
    </div>
  ),
  play: async ({ canvasElement }) => {
    await expect(
      canvasElement.querySelector('.fd-skeleton-text'),
    ).toHaveAttribute('aria-hidden', 'true');
  },
};
