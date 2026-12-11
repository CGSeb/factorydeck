import type { Meta, StoryObj } from '@storybook/react-vite';
import { memoryDataRouter } from './story-router.ts';
import { expect, fn, userEvent, waitFor, within } from 'storybook/test';
import { afterRefreshes, heldAfterFirst, storyGate } from './story-gate.ts';
import {
  addedConnection,
  addingTracker,
  pendingAdd,
  someConnections,
  trackersLoaderOf,
  trackersResponse,
} from './trackers-fixtures.ts';
import {
  ADD_CONNECTION,
  CANCEL,
  CHECKING_WITH_LINEAR,
  EMPTY_TRACKER,
  SAVE,
} from './trackers-view.ts';
import { TrackersPage } from './TrackersPage.tsx';

const meta = {
  component: TrackersPage,
  args: {
    loadTrackers: trackersLoaderOf(trackersResponse(someConnections)),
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

function rowTexts(canvasElement: HTMLElement): string[][] {
  return [...canvasElement.querySelectorAll('[role="region"] tbody tr')].map(
    (row) => [...row.children].map((cell) => cell.textContent),
  );
}

function rowNames(canvasElement: HTMLElement): string[] {
  return rowTexts(canvasElement).map(([name]) => name ?? '');
}

async function openAndFill(canvasElement: HTMLElement): Promise<void> {
  const canvas = within(canvasElement);
  await userEvent.click(
    await canvas.findByRole('button', { name: ADD_CONNECTION }),
  );
  await canvas.findByRole('dialog', { name: ADD_CONNECTION });
  await userEvent.type(canvas.getByLabelText('Name'), 'Mobile');
  await userEvent.type(canvas.getByLabelText('Default team'), 'ENG');
  await userEvent.type(canvas.getByLabelText('API key'), 'lin_api_example');
}

export const AddChecking: Story = {
  name: 'Add: checking with Linear, the list stays',
  args: { addTracker: fn(pendingAdd()) },
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    await openAndFill(canvasElement);
    await userEvent.click(canvas.getByRole('button', { name: SAVE }));
    await expect(
      await canvas.findByRole('button', { name: CHECKING_WITH_LINEAR }),
    ).toBeDisabled();
    await userEvent.click(
      canvas.getByRole('button', { name: CHECKING_WITH_LINEAR }),
    );
    await expect(args.addTracker).toHaveBeenCalledTimes(1);
    await expect(args.addTracker).toHaveBeenCalledWith({
      ...EMPTY_TRACKER,
      name: 'Mobile',
      team: 'ENG',
      token: 'lin_api_example',
    });
    await expect(rowNames(canvasElement)).toEqual(['acme', 'Support desk']);
  },
};

const addedGate = storyGate();

export const AddSaved: Story = {
  name: 'Add: the new row shows at once, in the name order',
  args: {
    loadTrackers: fn(
      heldAfterFirst(addedGate, () => trackersResponse(someConnections)),
    ),
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await openAndFill(canvasElement);
    await userEvent.click(canvas.getByRole('button', { name: SAVE }));
    await waitFor(() => expect(canvas.queryByRole('dialog')).toBeNull());
    await expect(rowNames(canvasElement)).toEqual([
      'acme',
      'Mobile',
      'Support desk',
    ]);
    await expect(canvas.getByText('3 connections')).toBeVisible();
    await expect(
      canvas.getByRole('button', { name: ADD_CONNECTION }),
    ).toHaveFocus();
    addedGate.open();
  },
};

export const AddRefusedKey: Story = {
  name: 'Add: BAD_TOKEN under API key, no row added',
  args: {
    addTracker: fn(
      addingTracker({
        status: 'invalid',
        field: 'token',
        message: 'Linear refused this API key.',
      }),
    ),
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await openAndFill(canvasElement);
    await userEvent.click(canvas.getByRole('button', { name: SAVE }));
    const key = canvas.getByLabelText('API key');
    await waitFor(() =>
      expect(key).toHaveAccessibleDescription('Linear refused this API key.'),
    );
    await expect(canvas.getByRole('dialog')).toBeVisible();
    await expect(rowNames(canvasElement)).toEqual(['acme', 'Support desk']);
  },
};

const removedGate = storyGate();

export const AddedThenRemovedElsewhere: Story = {
  name: 'Add: a row removed elsewhere after the server listed it goes away',
  args: {
    loadTrackers: fn(
      heldAfterFirst(removedGate, (call) => ({
        ...trackersResponse(
          call === 2 ? [...someConnections, addedConnection] : someConnections,
        ),
        refreshSeconds: call === 2 ? 0 : 3600,
      })),
    ),
  },
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    await openAndFill(canvasElement);
    await userEvent.click(canvas.getByRole('button', { name: SAVE }));
    await waitFor(() => expect(canvas.queryByRole('dialog')).toBeNull());
    await expect(rowNames(canvasElement)).toEqual([
      'acme',
      'Mobile',
      'Support desk',
    ]);
    removedGate.open();
    await waitFor(() => expect(args.loadTrackers).toHaveBeenCalledTimes(3));
    await waitFor(() =>
      expect(rowNames(canvasElement)).toEqual(['acme', 'Support desk']),
    );
  },
};

const refreshGate = storyGate();

export const RefreshKeepsTheDialog: Story = {
  name: 'A refresh while the dialog is open changes none of its fields',
  args: {
    loadTrackers: fn(
      heldAfterFirst(refreshGate, (call) => ({
        ...trackersResponse(call === 1 ? someConnections : [addedConnection]),
        refreshSeconds: 0,
      })),
    ),
  },
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    await openAndFill(canvasElement);
    refreshGate.open();
    await afterRefreshes([args.loadTrackers]);
    await waitFor(() => expect(rowNames(canvasElement)).toEqual(['Mobile']));
    await expect(canvas.getByLabelText('Name')).toHaveValue('Mobile');
    await expect(canvas.getByLabelText('Default team')).toHaveValue('ENG');
    await expect(canvas.getByLabelText('API key')).toHaveValue(
      'lin_api_example',
    );
  },
};

export const CancelDropsTheKey: Story = {
  name: 'Cancel closes without asking and drops the key',
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    await openAndFill(canvasElement);
    await userEvent.click(canvas.getByRole('button', { name: CANCEL }));
    await expect(canvas.queryByRole('dialog')).toBeNull();
    await userEvent.click(canvas.getByRole('button', { name: ADD_CONNECTION }));
    await expect(canvas.getByLabelText('API key')).toHaveValue('');
    await expect(canvas.getByLabelText('Name')).toHaveValue('');
    await userEvent.keyboard('{Escape}');
    await expect(canvas.queryByRole('dialog')).toBeNull();
    await expect(args.addTracker).not.toHaveBeenCalled();
  },
};

export const AddNotAnswering: Story = {
  name: 'Add: Linear not answering, above the buttons',
  args: {
    addTracker: fn(
      addingTracker({ status: 'failed', message: 'Linear did not answer.' }),
    ),
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await openAndFill(canvasElement);
    await userEvent.click(canvas.getByRole('button', { name: SAVE }));
    await expect(
      await within(canvas.getByRole('dialog')).findByText(
        'Linear did not answer.',
      ),
    ).toBeVisible();
  },
};
