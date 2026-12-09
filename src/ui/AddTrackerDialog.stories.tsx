import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, userEvent, waitFor, within } from 'storybook/test';
import { AddTrackerDialog } from './AddTrackerDialog.tsx';
import { optionTexts } from './components/select-test.ts';
import { DATABASE_UNREACHABLE, SERVER_UNREACHABLE } from './auth-api.ts';
import type { TrackerField } from './trackers-api.ts';
import {
  addedConnection,
  addingTracker,
  pendingAdd,
} from './trackers-fixtures.ts';
import {
  ADD_CONNECTION,
  CANCEL,
  CHECKING_WITH_LINEAR,
  EMPTY_TRACKER,
  KIND,
  LINEAR_KEY_HINT,
  SAVE,
} from './trackers-view.ts';

const meta = {
  component: AddTrackerDialog,
  args: {
    addTracker: fn(
      addingTracker({ status: 'added', connection: addedConnection }),
    ),
    onAdded: fn(),
    onClose: fn(),
  },
} satisfies Meta<typeof AddTrackerDialog>;

export default meta;

type Story = StoryObj<typeof meta>;

const LABELS: Partial<Record<TrackerField, string>> = {
  name: 'Name',
  team: 'Default team',
  token: 'API key',
};

async function fill(
  canvasElement: HTMLElement,
  values = { name: 'Mobile', team: 'ENG', token: 'lin_api_example' },
): Promise<void> {
  const canvas = within(canvasElement);
  await userEvent.type(canvas.getByLabelText('Name'), values.name);
  await userEvent.type(canvas.getByLabelText('Default team'), values.team);
  await userEvent.type(canvas.getByLabelText('API key'), values.token);
}

async function fillAndSave(canvasElement: HTMLElement): Promise<void> {
  await fill(canvasElement);
  await userEvent.click(
    within(canvasElement).getByRole('button', { name: SAVE }),
  );
}

async function expectUnder(
  canvasElement: HTMLElement,
  field: TrackerField,
  message: string,
): Promise<void> {
  const input = within(canvasElement).getByLabelText(LABELS[field] ?? field);
  await waitFor(() => expect(input).toHaveAccessibleDescription(message));
  await expect(input).toHaveAttribute('aria-invalid', 'true');
  await expect(input).toHaveFocus();
  await expect(input).not.toHaveAttribute('readonly');
}

async function expectAboveTheButtons(
  canvasElement: HTMLElement,
  message: string,
): Promise<void> {
  const canvas = within(canvasElement);
  await waitFor(() =>
    expect(
      canvasElement.querySelector('.fd-invite-form-error'),
    ).toHaveTextContent(message),
  );
  for (const label of Object.values(LABELS)) {
    await expect(canvas.getByLabelText(label)).toHaveAttribute(
      'aria-invalid',
      'false',
    );
  }
}

async function expectFieldsKept(canvasElement: HTMLElement): Promise<void> {
  const canvas = within(canvasElement);
  await expect(canvas.getByLabelText('Name')).toHaveValue('Mobile');
  await expect(canvas.getByLabelText('Default team')).toHaveValue('ENG');
  await expect(canvas.getByLabelText('API key')).toHaveValue('lin_api_example');
}

export const AddForm: Story = {
  name: 'Add form: Save once the three fields are filled',
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    const dialog = canvas.getByRole('dialog', { name: ADD_CONNECTION });
    await expect(dialog).toHaveAccessibleDescription(LINEAR_KEY_HINT);
    const kind = canvas.getByRole('combobox', { name: KIND });
    await waitFor(() => expect(kind).toHaveFocus());
    await expect(kind).toHaveTextContent('Linear');
    await expect(await optionTexts(kind)).toEqual(['Linear', 'Jira']);
    await expect(
      [...dialog.querySelectorAll('label')].map((label) => label.textContent),
    ).toEqual(['Kind', 'Name', 'Default team', 'API key']);
    const key = canvas.getByLabelText('API key');
    await expect(key).toHaveAttribute('type', 'password');
    await expect(key).toHaveAttribute('autocomplete', 'new-password');
    const save = canvas.getByRole('button', { name: SAVE });
    await expect(save).toBeDisabled();
    await fill(canvasElement, { name: 'Mobile', team: 'ENG', token: '   ' });
    await expect(save).toBeDisabled();
    await userEvent.type(key, 'lin_api_example');
    await expect(save).toBeEnabled();
    await userEvent.click(save);
    await waitFor(() =>
      expect(args.onAdded).toHaveBeenCalledWith(addedConnection),
    );
    await expect(args.addTracker).toHaveBeenCalledWith({
      ...EMPTY_TRACKER,
      name: 'Mobile',
      team: 'ENG',
      token: '   lin_api_example',
    });
  },
};

export const Checking: Story = {
  name: 'Checking with Linear: read-only fields, one request',
  args: { addTracker: fn(pendingAdd()) },
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    await fillAndSave(canvasElement);
    const checking = await canvas.findByRole('button', {
      name: CHECKING_WITH_LINEAR,
    });
    await expect(checking).toBeDisabled();
    for (const label of Object.values(LABELS)) {
      await expect(canvas.getByLabelText(label)).toHaveAttribute('readonly');
    }
    await userEvent.type(canvas.getByLabelText('API key'), '{Enter}');
    await expect(args.addTracker).toHaveBeenCalledTimes(1);
    await expectFieldsKept(canvasElement);
  },
};

export const RefusedKey: Story = {
  name: 'BAD_TOKEN: under API key',
  args: {
    addTracker: fn(
      addingTracker({
        status: 'invalid',
        field: 'token',
        message: 'Linear refused this API key.',
      }),
    ),
  },
  play: async ({ canvasElement, args }) => {
    await fillAndSave(canvasElement);
    await expectUnder(canvasElement, 'token', 'Linear refused this API key.');
    await expectFieldsKept(canvasElement);
    await expect(args.onAdded).not.toHaveBeenCalled();
  },
};

export const UnknownTeam: Story = {
  name: 'NO_TEAM: under Default team',
  args: {
    addTracker: fn(
      addingTracker({
        status: 'invalid',
        field: 'team',
        message: 'Linear has no team ENG that this key can read.',
      }),
    ),
  },
  play: async ({ canvasElement }) => {
    await fillAndSave(canvasElement);
    await expectUnder(
      canvasElement,
      'team',
      'Linear has no team ENG that this key can read.',
    );
    await expectFieldsKept(canvasElement);
  },
};

export const NameTaken: Story = {
  name: 'NAME_TAKEN: under Name',
  args: {
    addTracker: fn(
      addingTracker({
        status: 'invalid',
        field: 'name',
        message: 'Another connection is already named Mobile.',
      }),
    ),
  },
  play: async ({ canvasElement }) => {
    await fillAndSave(canvasElement);
    await expectUnder(
      canvasElement,
      'name',
      'Another connection is already named Mobile.',
    );
    await expectFieldsKept(canvasElement);
  },
};

export const LinearNotAnswering: Story = {
  name: 'TRACKER_UNREACHABLE: above the buttons',
  args: {
    addTracker: fn(
      addingTracker({ status: 'failed', message: 'Linear did not answer.' }),
    ),
  },
  play: async ({ canvasElement }) => {
    await fillAndSave(canvasElement);
    await expectAboveTheButtons(canvasElement, 'Linear did not answer.');
    await expectFieldsKept(canvasElement);
    await expect(
      within(canvasElement).getByRole('button', { name: SAVE }),
    ).toBeEnabled();
  },
};

export const ServerUnreachable: Story = {
  name: 'Network error: above the buttons',
  args: {
    addTracker: fn(
      addingTracker({ status: 'failed', message: SERVER_UNREACHABLE }),
    ),
  },
  play: async ({ canvasElement }) => {
    await fillAndSave(canvasElement);
    await expectAboveTheButtons(canvasElement, SERVER_UNREACHABLE);
  },
};

export const DatabaseUnreachable: Story = {
  name: 'Database 503: above the buttons',
  args: {
    addTracker: fn(
      addingTracker({ status: 'failed', message: DATABASE_UNREACHABLE }),
    ),
  },
  play: async ({ canvasElement }) => {
    await fillAndSave(canvasElement);
    await expectAboveTheButtons(canvasElement, DATABASE_UNREACHABLE);
  },
};

export const CancelAndEscape: Story = {
  name: 'Cancel and Escape close without asking',
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    await fill(canvasElement);
    await userEvent.click(canvas.getByRole('button', { name: CANCEL }));
    await expect(args.onClose).toHaveBeenCalledTimes(1);
    await userEvent.keyboard('{Escape}');
    await expect(args.onClose).toHaveBeenCalledTimes(2);
    await expect(args.addTracker).not.toHaveBeenCalled();
  },
};
