import type { Meta, StoryObj } from '@storybook/react-vite';
import { type ReactElement, useState } from 'react';
import { expect, fn, userEvent, waitFor, within } from 'storybook/test';
import { heldMotionTimer } from './components/motion-timer.ts';
import {
  ROW_ARRIVE_CLASS,
  ROW_LEAVE_CLASS,
  RowMotionContext,
  useRowMotionStore,
} from './components/row-motion.ts';
import {
  heldMotionFrame,
  reducedMotionQuery,
} from './components/story-motion.ts';
import { TrackersTable } from './TrackersTable.tsx';
import {
  addedConnection,
  jiraConnection,
  someConnections,
} from './trackers-fixtures.ts';
import { trackerRowKey } from './trackers-view.ts';

const meta = {
  component: TrackersTable,
  args: {
    connections: [...someConnections, jiraConnection],
    actions: { onEdit: fn(), onRemove: fn() },
  },
} satisfies Meta<typeof TrackersTable>;

export default meta;

type Story = StoryObj<typeof meta>;

export const KindBadges: Story = {
  play: async ({ canvasElement }) => {
    const badges = [
      ...canvasElement.querySelectorAll<HTMLElement>('.fd-tracker-kind'),
    ].map(({ textContent, style }) => [
      textContent,
      style.background,
      style.color,
    ]);
    await expect(badges.at(0)).toEqual([
      'Linear',
      'var(--fd-accent-soft)',
      'var(--fd-accent-ink)',
    ]);
    await expect(badges.at(-1)).toEqual([
      'Jira',
      'var(--fd-info-bg)',
      'var(--fd-info)',
    ]);
  },
};

function MovingRows(): ReactElement {
  const motion = useRowMotionStore();
  const [connections, setConnections] = useState(someConnections);
  const listed = connections.some(({ id }) => id === addedConnection.id);
  return (
    <RowMotionContext value={motion}>
      <button
        type="button"
        onClick={() => {
          motion.arrive(trackerRowKey(addedConnection.id));
          setConnections((previous) => [...previous, addedConnection]);
        }}
        disabled={listed}
      >
        Add
      </button>
      <button
        type="button"
        onClick={() => {
          motion.leave(trackerRowKey(addedConnection.id));
          setConnections(someConnections);
        }}
        disabled={!listed}
      >
        Remove
      </button>
      <TrackersTable
        connections={connections}
        actions={{ onEdit: undefined, onRemove: undefined }}
      />
    </RowMotionContext>
  );
}

function rowOf(canvasElement: HTMLElement, name: string): HTMLElement {
  const row = within(canvasElement)
    .getByRole('rowheader', { name })
    .closest('tr');
  if (row === null) throw new Error(`No row for ${name}`);
  return row;
}

const arriving = heldMotionTimer();

export const RowFadesIn: Story = {
  name: 'A row added by the person fades in, the others stay still',
  decorators: [heldMotionFrame(arriving)],
  render: () => <MovingRows />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole('button', { name: 'Add' }));
    const added = rowOf(canvasElement, addedConnection.name);
    await expect(added).toHaveClass(ROW_ARRIVE_CLASS);
    const [first] = someConnections;
    await expect(rowOf(canvasElement, first?.name ?? '')).not.toHaveClass(
      ROW_ARRIVE_CLASS,
    );
    arriving.release();
    await waitFor(() => expect(added).not.toHaveClass(ROW_ARRIVE_CLASS));
  },
};

const leaving = heldMotionTimer();

export const RowFadesOut: Story = {
  name: 'A row removed by the person fades out, inert and hidden',
  decorators: [heldMotionFrame(leaving)],
  render: () => <MovingRows />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole('button', { name: 'Add' }));
    leaving.release();
    await userEvent.click(canvas.getByRole('button', { name: 'Remove' }));
    await expect(
      canvas.queryByRole('rowheader', { name: addedConnection.name }),
    ).toBeNull();
    const ghost = await waitFor(() => {
      const found = canvasElement.querySelector<HTMLElement>(
        `tr.${ROW_LEAVE_CLASS}`,
      );
      if (found === null) throw new Error('No leaving row');
      return found;
    });
    await expect(ghost).toHaveAttribute('aria-hidden', 'true');
    await expect(ghost).toHaveAttribute('inert');
    await expect(ghost).toHaveTextContent(addedConnection.name);
    leaving.release();
    await waitFor(() =>
      expect(canvasElement.querySelector(`tr.${ROW_LEAVE_CLASS}`)).toBeNull(),
    );
  },
};

export const ReducedMotion: Story = {
  name: 'Under reduced motion, rows arrive and leave at once',
  decorators: [reducedMotionQuery],
  render: () => <MovingRows />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole('button', { name: 'Add' }));
    await expect(rowOf(canvasElement, addedConnection.name)).not.toHaveClass(
      ROW_ARRIVE_CLASS,
    );
    await userEvent.click(canvas.getByRole('button', { name: 'Remove' }));
    await expect(canvasElement.querySelectorAll('tbody tr')).toHaveLength(
      someConnections.length,
    );
  },
};
