import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, userEvent, waitFor, within } from 'storybook/test';
import { DATABASE_UNREACHABLE } from './auth-api.ts';
import { afterRefreshes, heldAfterFirst, storyGate } from './story-gate.ts';
import { memoryDataRouter } from './story-router.ts';
import {
  addedConnection,
  CONNECTION_IN_USE_MESSAGE,
  deferredRemove,
  pendingRemove,
  removingTracker,
  someConnections,
  trackersLoaderOf,
  trackersResponse,
} from './trackers-fixtures.ts';
import { CANCEL, REMOVE, REMOVING } from './trackers-view.ts';
import { TrackersPage } from './TrackersPage.tsx';

const meta = {
  component: TrackersPage,
  args: {
    loadTrackers: trackersLoaderOf(trackersResponse(someConnections)),
    removeTracker: fn(removingTracker({ status: 'removed' })),
  },
  decorators: [
    (Story) =>
      memoryDataRouter('/trackers', [{ path: '*', element: <Story /> }]),
  ],
} satisfies Meta<typeof TrackersPage>;

export default meta;

type Story = StoryObj<typeof meta>;

function rowNames(canvasElement: HTMLElement): string[] {
  return [
    ...canvasElement.querySelectorAll('tbody tr:not([data-leaving]) th'),
  ].map((cell) => cell.textContent);
}

async function askRemoval(
  canvasElement: HTMLElement,
  name = 'acme',
): Promise<HTMLElement> {
  const canvas = within(canvasElement);
  await userEvent.click(
    await canvas.findByRole('button', { name: `Remove ${name}` }),
  );
  return canvas.findByRole('dialog', {
    name: `Remove the connection ${name}?`,
  });
}

async function confirm(dialog: HTMLElement): Promise<void> {
  await userEvent.click(within(dialog).getByRole('button', { name: REMOVE }));
}

const removedGate = storyGate();

export const Removed: Story = {
  name: 'Remove: on 204 the dialog closes and the row disappears',
  args: {
    loadTrackers: fn(
      heldAfterFirst(removedGate, () => trackersResponse(someConnections)),
    ),
  },
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    await expect(
      canvas.queryByRole('button', { name: 'Edit acme' }),
    ).toBeNull();
    await confirm(await askRemoval(canvasElement));
    await waitFor(() => expect(canvas.queryByRole('dialog')).toBeNull());
    await expect(rowNames(canvasElement)).toEqual(['Support desk']);
    await expect(canvas.getByText('1 connection')).toBeVisible();
    await expect(args.removeTracker).toHaveBeenCalledWith(2);
    removedGate.open();
  },
};

export const Removing: Story = {
  name: 'Remove: Removing… while it runs, the rows stay',
  args: { removeTracker: fn(pendingRemove()) },
  play: async ({ canvasElement, args }) => {
    const dialog = await askRemoval(canvasElement);
    await confirm(dialog);
    const removing = await within(dialog).findByRole('button', {
      name: REMOVING,
    });
    await expect(removing).toBeDisabled();
    await userEvent.click(removing);
    await expect(args.removeTracker).toHaveBeenCalledTimes(1);
    await expect(rowNames(canvasElement)).toEqual(['acme', 'Support desk']);
  },
};

export const InUse: Story = {
  name: 'Remove: CONNECTION_IN_USE keeps the dialog open with its message',
  args: {
    removeTracker: fn(
      removingTracker({ status: 'failed', message: CONNECTION_IN_USE_MESSAGE }),
    ),
  },
  play: async ({ canvasElement }) => {
    const dialog = await askRemoval(canvasElement);
    await confirm(dialog);
    await expect(
      await within(dialog).findByText(CONNECTION_IN_USE_MESSAGE),
    ).toBeVisible();
    await expect(
      within(dialog).getByRole('button', { name: REMOVE }),
    ).toBeEnabled();
    await expect(
      within(dialog).getByRole('button', { name: REMOVE }),
    ).toHaveFocus();
    await expect(rowNames(canvasElement)).toEqual(['acme', 'Support desk']);
  },
};

export const DatabaseDown: Story = {
  name: 'Remove: a 503 reads the database message',
  args: {
    removeTracker: fn(
      removingTracker({ status: 'failed', message: DATABASE_UNREACHABLE }),
    ),
  },
  play: async ({ canvasElement }) => {
    const dialog = await askRemoval(canvasElement);
    await confirm(dialog);
    await expect(
      await within(dialog).findByText(DATABASE_UNREACHABLE),
    ).toBeVisible();
    await expect(
      within(dialog).getByRole('button', { name: REMOVE }),
    ).toHaveFocus();
  },
};

const missingGate = storyGate();

export const RemovedMeanwhile: Story = {
  name: 'Remove: a 404 closes the dialog, drops the row and reads the list again',
  args: {
    loadTrackers: fn(
      heldAfterFirst(missingGate, (call) =>
        trackersResponse(
          call === 1 ? someConnections : someConnections.slice(1),
        ),
      ),
    ),
    removeTracker: fn(removingTracker({ status: 'missing' })),
  },
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    await confirm(await askRemoval(canvasElement));
    await waitFor(() => expect(canvas.queryByRole('dialog')).toBeNull());
    await expect(rowNames(canvasElement)).toEqual(['Support desk']);
    await waitFor(() => expect(args.loadTrackers).toHaveBeenCalledTimes(2));
    missingGate.open();
  },
};

export const CancelAndOutside: Story = {
  name: 'Remove: Cancel, Escape or a click outside closes it',
  args: {
    loadTrackers: trackersLoaderOf(trackersResponse(someConnections, false)),
  },
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    const dialog = await askRemoval(canvasElement);
    await waitFor(() =>
      expect(
        within(dialog).getByRole('button', { name: CANCEL }),
      ).toHaveFocus(),
    );
    await userEvent.click(within(dialog).getByRole('button', { name: CANCEL }));
    await expect(canvas.queryByRole('dialog')).toBeNull();
    await askRemoval(canvasElement);
    await userEvent.keyboard('{Escape}');
    await expect(canvas.queryByRole('dialog')).toBeNull();
    await askRemoval(canvasElement);
    const backdrop = canvasElement.querySelector('.fd-dialog-backdrop');
    if (backdrop instanceof HTMLElement) await userEvent.click(backdrop);
    await expect(canvas.queryByRole('dialog')).toBeNull();
    await confirm(await askRemoval(canvasElement));
    await waitFor(() => expect(args.removeTracker).toHaveBeenCalledTimes(1));
  },
};

const overlapping = deferredRemove();
const overlappingGate = storyGate();

export const CancelledWhileRemoving: Story = {
  name: 'Remove: after cancelling a running removal, another can be removed and the rows stay until both answer',
  args: {
    loadTrackers: fn(
      heldAfterFirst(overlappingGate, (call) => ({
        ...trackersResponse(call === 1 ? someConnections : [addedConnection]),
        refreshSeconds: 0,
      })),
    ),
    removeTracker: fn(overlapping.remove),
  },
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    const first = await askRemoval(canvasElement);
    await confirm(first);
    await within(first).findByRole('button', { name: REMOVING });
    await userEvent.click(within(first).getByRole('button', { name: CANCEL }));
    await expect(canvas.queryByRole('dialog')).toBeNull();
    const second = await askRemoval(canvasElement, 'Support desk');
    await confirm(second);
    await expect(
      await within(second).findByRole('button', { name: REMOVING }),
    ).toBeDisabled();
    await expect(args.removeTracker).toHaveBeenLastCalledWith(1);
    overlapping.answer(2, { status: 'removed' });
    await waitFor(() =>
      expect(rowNames(canvasElement)).toEqual(['Support desk']),
    );
    overlappingGate.open();
    await afterRefreshes([args.loadTrackers]);
    await expect(rowNames(canvasElement)).toEqual(['Support desk']);
    overlapping.answer(1, { status: 'removed' });
    await waitFor(() => expect(rowNames(canvasElement)).toEqual(['Mobile']));
  },
};
