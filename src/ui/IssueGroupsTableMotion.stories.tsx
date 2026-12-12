import type { Meta, StoryObj } from '@storybook/react-vite';
import { MemoryRouter } from 'react-router';
import { expect, userEvent, within } from 'storybook/test';
import { RISE_CLASS } from './components/DataTable.tsx';
import { heldMotionTimer } from './components/motion-timer.ts';
import {
  heldMotionFrame,
  reducedMotionQuery,
  settleMotion,
} from './components/story-motion.ts';
import { boardFeatures } from './feature-board-fixtures.ts';
import { featureList } from './feature-fixtures.ts';
import { writeGroupFolds } from './group-folds.ts';
import { IssueGroupsTable } from './IssueGroupsTable.tsx';
import { ISSUE_GROUP_FOLDS } from './issue-groups-state.ts';
import { titled } from './row-title.ts';

const meta = {
  title: 'IssueGroupsTable/Motion',
  component: IssueGroupsTable,
  args: {
    list: featureList(boardFeatures),
    filters: { period: 'all', project: undefined },
    sort: 'last',
    stage: null,
  },
  decorators: [
    (Story) => {
      writeGroupFolds(ISSUE_GROUP_FOLDS, {});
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

function toggle(canvasElement: HTMLElement, name: string): HTMLElement {
  return within(canvasElement).getByRole('button', { name });
}

function rowsOf(button: HTMLElement): Element | null {
  return button.closest('.fd-grouped-group')?.querySelector('table') ?? null;
}

const foldMotion = heldMotionTimer();

export const FoldAndOpen: Story = {
  decorators: [heldMotionFrame(foldMotion)],
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const working = toggle(canvasElement, 'Working 2');
    await userEvent.click(working);
    await expect(working).toHaveAttribute('aria-expanded', 'false');
    await expect(working).toHaveFocus();
    const folding = rowsOf(working);
    await expect(folding).toHaveAttribute('data-fold', 'closing');
    await expect(folding).toHaveAttribute('aria-hidden', 'true');
    await expect(folding).toHaveAttribute('inert');
    await expect(
      canvas.queryByRole('rowheader', { name: titled('Typed errors (#58)') }),
    ).toBeNull();
    await settleMotion(foldMotion, canvasElement);
    await expect(rowsOf(working)).toBeNull();
    await userEvent.click(working);
    await expect(working).toHaveAttribute('aria-expanded', 'true');
    await expect(rowsOf(working)).toHaveAttribute('data-fold', 'opening');
    await expect(
      canvas.getByRole('rowheader', { name: titled('Typed errors (#58)') }),
    ).toBeVisible();
    await settleMotion(foldMotion, canvasElement);
    await expect(rowsOf(working)).not.toHaveAttribute('data-fold');
  },
};

const pressMotion = heldMotionTimer();

export const PressDuringMotion: Story = {
  decorators: [heldMotionFrame(pressMotion)],
  play: async ({ canvasElement }) => {
    const merged = toggle(canvasElement, 'Merged 3');
    await userEvent.click(merged);
    await expect(merged).toHaveAttribute('aria-expanded', 'true');
    await userEvent.click(merged);
    await expect(merged).toHaveAttribute('aria-expanded', 'true');
    await expect(rowsOf(merged)).toHaveAttribute('data-fold', 'opening');
    await expect(
      within(canvasElement).getByRole('rowheader', {
        name: titled('Export button (#52)'),
      }),
    ).toBeVisible();
    await settleMotion(pressMotion, canvasElement);
    await userEvent.click(merged);
    await expect(merged).toHaveAttribute('aria-expanded', 'false');
  },
};

const reducedMotion = heldMotionTimer();

export const FoldUnderReducedMotion: Story = {
  decorators: [heldMotionFrame(reducedMotion), reducedMotionQuery],
  play: async ({ canvasElement }) => {
    const working = toggle(canvasElement, 'Working 2');
    await userEvent.click(working);
    await expect(working).toHaveAttribute('aria-expanded', 'false');
    await expect(rowsOf(working)).toBeNull();
    await userEvent.click(working);
    await expect(rowsOf(working)).not.toHaveAttribute('data-fold');
  },
};

const riseMotion = heldMotionTimer();

export const FirstPaint: Story = {
  decorators: [heldMotionFrame(riseMotion)],
  play: async ({ canvasElement }) => {
    const rows = [...canvasElement.querySelectorAll('tr')];
    const risen = rows.filter((row) => row.classList.contains(RISE_CLASS));
    await expect(risen).toHaveLength(8);
    await expect(
      risen.map((row) => (row as HTMLElement).style.animationDelay),
    ).toEqual(
      Array.from(
        { length: 8 },
        (_, index) => `calc(${String(index)} * var(--fd-motion-stagger))`,
      ),
    );
    await expect(
      rows.filter(
        (row) =>
          row.closest('thead') !== null && row.classList.contains(RISE_CLASS),
      ),
    ).toHaveLength(0);
    await expect(
      new Set(risen.map((row) => row.closest('table'))).size,
    ).toBeGreaterThan(1);
    riseMotion.release();
    await expect(canvasElement.querySelector(`.${RISE_CLASS}`)).toBeNull();
  },
};
