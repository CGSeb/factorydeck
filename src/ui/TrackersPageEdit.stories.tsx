import type { Meta, StoryObj } from '@storybook/react-vite';
import { Link } from 'react-router';
import { expect, fn, userEvent, waitFor, within } from 'storybook/test';
import { afterRefreshes, heldAfterFirst, storyGate } from './story-gate.ts';
import { memoryDataRouter } from './story-router.ts';
import {
  addingTracker,
  addedConnection,
  deferredSave,
  removingTracker,
  renamedConnection,
  savingTracker,
  someConnections,
  trackersLoaderOf,
  trackersResponse,
} from './trackers-fixtures.ts';
import {
  ADD_CONNECTION,
  CANCEL,
  CONNECTION_NOT_SAVED,
  LEAVE_CONNECTION,
  SAVE,
  SAVING,
} from './trackers-view.ts';
import { TrackersPage } from './TrackersPage.tsx';

const meta = {
  component: TrackersPage,
  args: {
    loadTrackers: trackersLoaderOf(trackersResponse(someConnections)),
    addTracker: fn(
      addingTracker({ status: 'added', connection: addedConnection }),
    ),
    saveTracker: fn(
      savingTracker({ status: 'saved', connection: renamedConnection }),
    ),
    removeTracker: fn(removingTracker({ status: 'removed' })),
  },
  decorators: [
    (Story) =>
      memoryDataRouter('/trackers', [
        {
          path: '/trackers',
          element: (
            <>
              <Link to="/elsewhere">Elsewhere</Link>
              <Story />
            </>
          ),
        },
        { path: '/elsewhere', element: <p>Another page</p> },
      ]),
  ],
} satisfies Meta<typeof TrackersPage>;

export default meta;

type Story = StoryObj<typeof meta>;

function rowNames(canvasElement: HTMLElement): string[] {
  return [...canvasElement.querySelectorAll('tbody th')].map(
    (cell) => cell.textContent,
  );
}

async function openEdit(
  canvasElement: HTMLElement,
  name = 'acme',
): Promise<HTMLElement> {
  const canvas = within(canvasElement);
  await userEvent.click(
    await canvas.findByRole('button', { name: `Edit ${name}` }),
  );
  return canvas.findByRole('dialog', { name: `Edit ${name}` });
}

async function rename(canvasElement: HTMLElement, name: string): Promise<void> {
  const input = within(canvasElement).getByLabelText('Name');
  await userEvent.clear(input);
  await userEvent.type(input, name);
}

async function leave(canvasElement: HTMLElement): Promise<HTMLElement> {
  const canvas = within(canvasElement);
  await userEvent.click(canvas.getByRole('link', { name: 'Elsewhere' }));
  return canvas.findByRole('dialog', { name: LEAVE_CONNECTION });
}

export const EditOpens: Story = {
  name: 'Edit: each row opens its dialog, the focus on Name',
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findByRole('button', { name: 'Edit Support desk' });
    await expect(
      canvas.getByRole('button', { name: 'Remove acme' }),
    ).toBeVisible();
    const dialog = await openEdit(canvasElement);
    const name = within(dialog).getByLabelText('Name');
    await waitFor(() => expect(name).toHaveFocus());
    await expect(name).toHaveValue('acme');
    await expect(
      within(dialog).getByRole('button', { name: SAVE }),
    ).toBeDisabled();
  },
};

const savedGate = storyGate();

export const RenameSaved: Story = {
  name: 'Edit: a rename shows at once, at its place in the name order',
  args: {
    loadTrackers: fn(
      heldAfterFirst(savedGate, () => trackersResponse(someConnections)),
    ),
  },
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    await openEdit(canvasElement);
    await rename(canvasElement, 'Zeta');
    await userEvent.click(canvas.getByRole('button', { name: SAVE }));
    await waitFor(() => expect(canvas.queryByRole('dialog')).toBeNull());
    await expect(rowNames(canvasElement)).toEqual(['Support desk', 'Zeta']);
    await expect(args.saveTracker).toHaveBeenCalledWith(2, { name: 'Zeta' });
    await expect(
      canvas.getByRole('button', { name: 'Edit Zeta' }),
    ).toHaveFocus();
    savedGate.open();
  },
};

const missingGate = storyGate();

export const EditedRemovedMeanwhile: Story = {
  name: 'Edit: a 404 closes the dialog, drops the row and reads the list again',
  args: {
    loadTrackers: fn(
      heldAfterFirst(missingGate, (call) =>
        trackersResponse(
          call === 1 ? someConnections : someConnections.slice(1),
        ),
      ),
    ),
    saveTracker: fn(savingTracker({ status: 'missing' })),
  },
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    await openEdit(canvasElement);
    await rename(canvasElement, 'Zeta');
    await userEvent.click(canvas.getByRole('button', { name: SAVE }));
    await waitFor(() => expect(canvas.queryByRole('dialog')).toBeNull());
    await expect(rowNames(canvasElement)).toEqual(['Support desk']);
    await waitFor(() => expect(args.loadTrackers).toHaveBeenCalledTimes(2));
    missingGate.open();
  },
};

const refreshGate = storyGate();

export const RefreshKeepsTheEditDialog: Story = {
  name: 'Edit: a refresh while the dialog is open changes none of its fields',
  args: {
    loadTrackers: fn(
      heldAfterFirst(refreshGate, (call) => ({
        ...trackersResponse(
          call === 1 ? someConnections : [renamedConnection, addedConnection],
          call === 1,
        ),
        refreshSeconds: 0,
      })),
    ),
  },
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    await openEdit(canvasElement);
    await userEvent.type(canvas.getByLabelText('Default team'), '2');
    refreshGate.open();
    await afterRefreshes([args.loadTrackers]);
    await waitFor(() =>
      expect(rowNames(canvasElement)).toEqual(['Mobile', 'Zeta']),
    );
    await expect(
      canvas.getByRole('dialog', { name: 'Edit acme' }),
    ).toBeVisible();
    await expect(canvas.getByLabelText('Name')).toHaveValue('acme');
    await expect(canvas.getByLabelText('Default team')).toHaveValue('ENG2');
    await expect(canvas.getByLabelText('API key')).toBeEnabled();
  },
};

const inFlight = deferredSave();
const inFlightGate = storyGate();

export const RowsStayWhileSaving: Story = {
  name: 'Edit: the rows keep their place while the save runs',
  args: {
    loadTrackers: fn(
      heldAfterFirst(inFlightGate, (call) => ({
        ...trackersResponse(
          call === 1 ? someConnections : [addedConnection, ...someConnections],
        ),
        refreshSeconds: 0,
      })),
    ),
    saveTracker: fn(inFlight.save),
  },
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    await openEdit(canvasElement);
    await rename(canvasElement, 'Zeta');
    await userEvent.click(canvas.getByRole('button', { name: SAVE }));
    await canvas.findByRole('button', { name: SAVING });
    inFlightGate.open();
    await afterRefreshes([args.loadTrackers]);
    await expect(rowNames(canvasElement)).toEqual(['acme', 'Support desk']);
    inFlight.answer({ status: 'saved', connection: renamedConnection });
    await waitFor(() =>
      expect(rowNames(canvasElement)).toEqual([
        'Mobile',
        'Support desk',
        'Zeta',
      ]),
    );
  },
};

export const LeaveEditPrompt: Story = {
  name: 'Leave prompt: a changed edit dialog asks before leaving',
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await openEdit(canvasElement);
    await rename(canvasElement, 'Zeta');
    const prompt = await leave(canvasElement);
    await expect(prompt).toHaveAccessibleDescription(CONNECTION_NOT_SAVED);
    await userEvent.keyboard('{Escape}');
    await waitFor(() =>
      expect(
        canvas.queryByRole('dialog', { name: LEAVE_CONNECTION }),
      ).toBeNull(),
    );
    await expect(
      canvas.getByRole('dialog', { name: 'Edit acme' }),
    ).toBeVisible();
    await expect(canvas.getByLabelText('Name')).toHaveValue('Zeta');
    const again = await leave(canvasElement);
    await userEvent.click(within(again).getByRole('button', { name: 'Stay' }));
    await expect(canvas.getByLabelText('Name')).toHaveValue('Zeta');
    await userEvent.click(
      within(await leave(canvasElement)).getByRole('button', { name: 'Leave' }),
    );
    await expect(await canvas.findByText('Another page')).toBeVisible();
  },
};

export const LeaveAddPrompt: Story = {
  name: 'Leave prompt: a filled field of Add asks before leaving',
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(
      await canvas.findByRole('button', { name: ADD_CONNECTION }),
    );
    await userEvent.type(canvas.getByLabelText('Default team'), 'ENG');
    await expect(await leave(canvasElement)).toBeVisible();
  },
};

export const NoPromptUnchanged: Story = {
  name: 'Leave prompt: none for an edit dialog with no change',
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await openEdit(canvasElement);
    await userEvent.type(canvas.getByLabelText('Default team'), '{Backspace}G');
    await userEvent.click(canvas.getByRole('link', { name: 'Elsewhere' }));
    await expect(await canvas.findByText('Another page')).toBeVisible();
  },
};

export const CancelDoesNotAsk: Story = {
  name: 'Leave prompt: Cancel and Escape close without asking',
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await openEdit(canvasElement);
    await rename(canvasElement, 'Zeta');
    await userEvent.click(canvas.getByRole('button', { name: CANCEL }));
    await expect(canvas.queryByRole('dialog')).toBeNull();
    await openEdit(canvasElement);
    await rename(canvasElement, 'Zeta');
    await userEvent.keyboard('{Escape}');
    await expect(canvas.queryByRole('dialog')).toBeNull();
    await userEvent.click(canvas.getByRole('link', { name: 'Elsewhere' }));
    await expect(await canvas.findByText('Another page')).toBeVisible();
  },
};

export const EditWithoutSecretKey: Story = {
  name: 'Edit without the secret key: Edit stays enabled',
  args: {
    loadTrackers: trackersLoaderOf(trackersResponse(someConnections, false)),
  },
  play: async ({ canvasElement }) => {
    const dialog = await openEdit(canvasElement);
    await expect(within(dialog).getByLabelText('API key')).toBeDisabled();
  },
};
