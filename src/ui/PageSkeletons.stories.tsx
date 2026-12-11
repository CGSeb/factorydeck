import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, within } from 'storybook/test';
import {
  SettingsSkeleton,
  SummarySkeleton,
  TableCardSkeleton,
} from './PageSkeletons.tsx';
import type { TableLayout } from './components/table-columns.ts';
import {
  CLI_TABLE,
  PROJECTS_TABLE,
  TEAM_TABLE,
  TRACKERS_TABLE,
} from './table-layouts.ts';

const meta = {
  component: TableCardSkeleton,
  args: { layout: TEAM_TABLE },
} satisfies Meta<typeof TableCardSkeleton>;

export default meta;

type Story = StoryObj<typeof meta>;

function tableSkeleton(layout: TableLayout): Partial<Story> {
  return {
    args: { layout },
    play: async ({ canvasElement }) => {
      await expect(
        within(canvasElement).getByRole('status', { name: 'Loading' }),
      ).toBeVisible();
      await expect(
        [
          ...canvasElement.querySelectorAll('.fd-skeleton-table-box thead th'),
        ].map((cell) => cell.textContent),
      ).toEqual(layout.columns.map(({ label }) => label));
      await expect(
        [...canvasElement.querySelectorAll('col')].map(
          (col) => col.style.width,
        ),
      ).toEqual(layout.columns.map(({ width }) => width));
      const table = canvasElement.querySelector('table.fd-fixed-columns');
      await expect(table).toBeInstanceOf(HTMLTableElement);
      await expect(
        table instanceof HTMLTableElement ? table.style.minWidth : '',
      ).toBe(layout.minWidth);
      await expect(
        canvasElement.querySelectorAll('.fd-skeleton-table-row'),
      ).toHaveLength(3);
    },
  };
}

export const Team: Story = tableSkeleton(TEAM_TABLE);

export const Projects: Story = tableSkeleton(PROJECTS_TABLE);

export const Trackers: Story = tableSkeleton(TRACKERS_TABLE);

export const CliConnections: Story = tableSkeleton(CLI_TABLE);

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
