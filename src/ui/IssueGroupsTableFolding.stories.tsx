import type { Meta, StoryObj } from '@storybook/react-vite';
import { MemoryRouter } from 'react-router';
import { expect, userEvent, within } from 'storybook/test';
import { boardFeatures } from './feature-board-fixtures.ts';
import { featureList } from './feature-fixtures.ts';
import type { ListGroup } from './features-list.ts';
import { IssueGroupsTable } from './IssueGroupsTable.tsx';
import {
  type GroupFolds,
  groupFoldsKey,
  writeGroupFolds,
} from './group-folds.ts';
import { ISSUE_GROUP_FOLDS } from './issue-groups-state.ts';
import { heldMotionTimer } from './components/motion-timer.ts';
import { heldMotionFrame, settleMotion } from './components/story-motion.ts';
import { titled } from './row-title.ts';

const foldMotion = heldMotionTimer();

function storedGroups(): string | null {
  try {
    return window.localStorage.getItem(groupFoldsKey('features'));
  } catch {
    return null;
  }
}

function groupHeaders(canvasElement: HTMLElement): HTMLElement[] {
  return [...canvasElement.querySelectorAll<HTMLElement>('.fd-group-toggle')];
}

const meta = {
  title: 'IssueGroupsTable/Folding',
  component: IssueGroupsTable,
  args: {
    list: featureList(boardFeatures),
    filters: { period: 'all', project: undefined },
    sort: 'last',
    stage: null,
  },
  decorators: [
    (Story, { parameters }) => {
      writeGroupFolds(
        ISSUE_GROUP_FOLDS,
        (parameters as { groupFolds?: GroupFolds<ListGroup> }).groupFolds ?? {},
      );
      return (
        <MemoryRouter>
          <Story />
        </MemoryRouter>
      );
    },
  ],
} satisfies Meta<typeof IssueGroupsTable>;

export default meta;

type Story = StoryObj<typeof meta>;

export const DefaultFolded: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(
      canvas
        .getAllByRole('button', { expanded: false })
        .map((button) => button.textContent),
    ).toEqual(['Merged3', 'Closed1']);
    await expect(
      canvas
        .getAllByRole('button', { expanded: true })
        .map((button) => button.textContent),
    ).toEqual(['In review2', 'Working2', 'Backlog2', 'Unknown2']);
    await expect(
      canvas.queryByRole('rowheader', { name: titled('Export button (#52)') }),
    ).toBeNull();
    await expect(
      canvas.getByRole('rowheader', { name: titled('No work item') }),
    ).toBeVisible();
    await expect(
      canvas.getByRole('rowheader', { name: titled('Total') }),
    ).toBeVisible();
    await expect(storedGroups()).toBeNull();
  },
};

export const MergedOpened: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const merged = canvas.getByRole('button', { name: 'Merged 3' });
    await userEvent.click(merged);
    await expect(merged).toHaveAttribute('aria-expanded', 'true');
    await expect(
      canvas.getByRole('rowheader', { name: titled('Export button (#52)') }),
    ).toBeVisible();
    await expect(storedGroups()).toBe('{"merged":"open"}');
    await expect(
      canvas.getByRole('button', { name: 'Closed 1' }),
    ).toHaveAttribute('aria-expanded', 'false');
  },
};

export const MergedStageSelected: Story = {
  args: { stage: 'merged' },
  parameters: { groupFolds: { merged: 'folded' } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvasElement.querySelector('[aria-expanded]')).toBeNull();
    const headers = groupHeaders(canvasElement);
    await expect(headers.map((cell) => cell.textContent)).toEqual(['Merged3']);
    await expect(headers[0]?.tagName).toBe('SPAN');
    await expect(headers[0]?.querySelector('svg')).toBeNull();
    await expect(
      canvas.getByRole('rowheader', { name: titled('Export button (#52)') }),
    ).toBeVisible();
    await expect(canvas.getAllByRole('rowheader')).toHaveLength(3);
    await expect(storedGroups()).toBe('{"merged":"folded"}');
  },
};

export const FoldGroup: Story = {
  args: { sort: 'tokens' },
  decorators: [heldMotionFrame(foldMotion)],
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const toggle = canvas.getByRole('button', { name: 'Working 2' });
    await expect(toggle).toHaveAttribute('aria-expanded', 'true');
    await expect(
      canvas.getByRole('rowheader', { name: titled('Typed errors (#58)') }),
    ).toBeVisible();
    await userEvent.click(toggle);
    await expect(toggle).toHaveAttribute('aria-expanded', 'false');
    await expect(
      canvas.queryByRole('rowheader', { name: titled('Typed errors (#58)') }),
    ).toBeNull();
    await expect(storedGroups()).toBe('{"working":"folded"}');
    await settleMotion(foldMotion, canvasElement);
    await userEvent.click(toggle);
    await expect(toggle).toHaveAttribute('aria-expanded', 'true');
    await expect(
      canvas.getByRole('rowheader', { name: titled('Typed errors (#58)') }),
    ).toBeVisible();
    await expect(storedGroups()).toBe('{"working":"open"}');
  },
};

export const KeptFolded: Story = {
  parameters: { groupFolds: { backlog: 'folded', merged: 'open' } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(
      canvas
        .getAllByRole('button', { expanded: false })
        .map((button) => button.textContent),
    ).toEqual(['Backlog2', 'Closed1']);
    await expect(
      canvas.getByRole('rowheader', { name: titled('Export button (#52)') }),
    ).toBeVisible();
    await expect(
      canvas.getByRole('rowheader', { name: titled('Total') }),
    ).toBeVisible();
  },
};
