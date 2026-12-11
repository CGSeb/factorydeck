import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, userEvent, waitFor, within } from 'storybook/test';
import { heldAfterFirst, nextTask, storyGate } from './story-gate.ts';
import { memoryDataRouter } from './story-router.ts';
import type {
  LoadTrackers,
  RemoveTracker,
  RemoveTrackerOutcome,
  TrackerConnection,
  TrackersView,
} from './trackers-api.ts';
import {
  addedConnection,
  addingTracker,
  someConnections,
  trackersResponse,
} from './trackers-fixtures.ts';
import {
  ADD_CONNECTION,
  CANCEL,
  KIND,
  REMOVE,
  REMOVING,
  TRACKERS_TITLE,
} from './trackers-view.ts';
import { TrackersPage } from './TrackersPage.tsx';

interface TrackerStore {
  loadTrackers: LoadTrackers;
  removeTracker: RemoveTracker;
  answer: (outcome: RemoveTrackerOutcome) => void;
}

function trackerStore(
  options: { secretKey?: boolean; held?: boolean } = {},
): TrackerStore {
  const { secretKey = true, held = false } = options;
  let connections: TrackerConnection[] = [...someConnections];
  let answer: ((outcome: RemoveTrackerOutcome) => void) | undefined;
  return {
    loadTrackers: () =>
      Promise.resolve(trackersResponse(connections, secretKey)),
    removeTracker: (id) =>
      new Promise<RemoveTrackerOutcome>((resolve) => {
        answer = (outcome) => {
          if (outcome.status !== 'failed') {
            connections = connections.filter((item) => item.id !== id);
          }
          resolve(outcome);
        };
        if (!held) answer({ status: 'removed' });
      }),
    answer: (outcome) => {
      answer?.(outcome);
    },
  };
}

function missingStore(): TrackerStore {
  const store = trackerStore({ held: true });
  return {
    ...store,
    removeTracker: (id) => {
      const answered = store.removeTracker(id);
      store.answer({ status: 'missing' });
      return answered;
    },
  };
}

const removed = trackerStore();

const meta = {
  component: TrackersPage,
  args: {
    loadTrackers: removed.loadTrackers,
    removeTracker: fn(removed.removeTracker),
    addTracker: fn(
      addingTracker({ status: 'added', connection: addedConnection }),
    ),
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

async function removeWithKeyboard(
  canvasElement: HTMLElement,
  name = 'acme',
): Promise<HTMLElement> {
  const canvas = within(canvasElement);
  (await canvas.findByRole('button', { name: `Remove ${name}` })).focus();
  await userEvent.keyboard('{Enter}');
  const dialog = await canvas.findByRole('dialog', {
    name: `Remove the connection ${name}?`,
  });
  await waitFor(() =>
    expect(within(dialog).getByRole('button', { name: CANCEL })).toHaveFocus(),
  );
  await userEvent.tab();
  await expect(
    within(dialog).getByRole('button', { name: REMOVE }),
  ).toHaveFocus();
  await userEvent.keyboard('{Enter}');
  return dialog;
}

async function cancelWhileRemoving(
  canvasElement: HTMLElement,
  dialog: HTMLElement,
): Promise<void> {
  const canvas = within(canvasElement);
  await within(dialog).findByRole('button', { name: REMOVING });
  await userEvent.keyboard('{Escape}');
  await expect(canvas.queryByRole('dialog')).toBeNull();
  await expect(
    canvas.getByRole('button', { name: 'Remove acme' }),
  ).toHaveFocus();
}

async function expectAddFocused(canvasElement: HTMLElement): Promise<void> {
  const canvas = within(canvasElement);
  await waitFor(() => expect(canvas.queryByRole('dialog')).toBeNull());
  await waitFor(() =>
    expect(canvas.getByRole('button', { name: ADD_CONNECTION })).toHaveFocus(),
  );
  await expect(rowNames(canvasElement)).toEqual(['Support desk']);
}

export const FocusAfterRemoved: Story = {
  name: 'Remove focus: on 204 the focus goes to Add a connection',
  play: async ({ canvasElement, args }) => {
    await removeWithKeyboard(canvasElement);
    await expectAddFocused(canvasElement);
    await expect(args.removeTracker).toHaveBeenCalledWith(2);
  },
};

const missing = missingStore();

export const FocusAfterMissing: Story = {
  name: 'Remove focus: on 404 the focus goes to Add a connection',
  args: {
    loadTrackers: missing.loadTrackers,
    removeTracker: fn(missing.removeTracker),
  },
  play: async ({ canvasElement }) => {
    await removeWithKeyboard(canvasElement);
    await expectAddFocused(canvasElement);
  },
};

const elsewhere = trackerStore({ held: true });

export const FocusStaysOnAnotherControl: Story = {
  name: 'Remove focus: answered while the focus is on another control, it stays there',
  args: {
    loadTrackers: elsewhere.loadTrackers,
    removeTracker: fn(elsewhere.removeTracker),
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await cancelWhileRemoving(
      canvasElement,
      await removeWithKeyboard(canvasElement),
    );
    const other = canvas.getByRole('button', { name: 'Remove Support desk' });
    other.focus();
    elsewhere.answer({ status: 'removed' });
    await waitFor(() =>
      expect(rowNames(canvasElement)).toEqual(['Support desk']),
    );
    await nextTask();
    await expect(other).toHaveFocus();
  },
};

const inDialog = trackerStore({ held: true });

export const FocusStaysInAnotherDialog: Story = {
  name: 'Remove focus: answered while another dialog is open, the focus stays in it',
  args: {
    loadTrackers: inDialog.loadTrackers,
    removeTracker: fn(inDialog.removeTracker),
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await cancelWhileRemoving(
      canvasElement,
      await removeWithKeyboard(canvasElement),
    );
    await userEvent.click(canvas.getByRole('button', { name: ADD_CONNECTION }));
    const kind = within(
      await canvas.findByRole('group', { name: KIND }),
    ).getByRole('button', { name: 'Linear' });
    await waitFor(() => expect(kind).toHaveFocus());
    inDialog.answer({ status: 'removed' });
    await waitFor(() =>
      expect(rowNames(canvasElement)).toEqual(['Support desk']),
    );
    await nextTask();
    await expect(kind).toHaveFocus();
  },
};

const noAdd = trackerStore();

export const FocusWithoutAddButton: Story = {
  name: 'Remove focus: without Add a connection the focus moves nowhere',
  args: {
    loadTrackers: noAdd.loadTrackers,
    removeTracker: fn(noAdd.removeTracker),
  },
  render: ({ loadTrackers, removeTracker }) => (
    <TrackersPage loadTrackers={loadTrackers} removeTracker={removeTracker} />
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await removeWithKeyboard(canvasElement);
    await waitFor(() =>
      expect(rowNames(canvasElement)).toEqual(['Support desk']),
    );
    await expect(canvas.queryByRole('dialog')).toBeNull();
    await nextTask();
    await expect(document.activeElement).toBe(document.body);
  },
};

const noKey = trackerStore({ secretKey: false });

export const FocusWithAddDisabled: Story = {
  name: 'Remove focus: with Add a connection disabled the focus moves nowhere',
  args: {
    loadTrackers: noKey.loadTrackers,
    removeTracker: fn(noKey.removeTracker),
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await removeWithKeyboard(canvasElement);
    await waitFor(() =>
      expect(rowNames(canvasElement)).toEqual(['Support desk']),
    );
    await expect(
      canvas.getByRole('button', { name: ADD_CONNECTION }),
    ).toBeDisabled();
    await nextTask();
    await expect(document.activeElement).toBe(document.body);
  },
};

const downGate = storyGate();
const down = trackerStore();

export const FocusWhenListUnreachable: Story = {
  name: 'Remove focus: when the list read again answers 503, the focus goes to the title',
  args: {
    loadTrackers: fn(
      heldAfterFirst(downGate, (call): TrackersView =>
        call === 1
          ? trackersResponse(someConnections)
          : { status: 'unreachable', refreshSeconds: 3600 },
      ),
    ),
    removeTracker: fn(down.removeTracker),
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await removeWithKeyboard(canvasElement);
    await expectAddFocused(canvasElement);
    downGate.open();
    await waitFor(() =>
      expect(
        canvas.getByRole('heading', { level: 1, name: TRACKERS_TITLE }),
      ).toHaveFocus(),
    );
    await expect(
      canvas.queryByRole('button', { name: ADD_CONNECTION }),
    ).toBeNull();
  },
};
