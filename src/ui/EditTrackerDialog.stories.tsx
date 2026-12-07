import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, userEvent, waitFor, within } from 'storybook/test';
import { EditTrackerDialog } from './EditTrackerDialog.tsx';
import {
  DEFAULT_TEAM_IN_USE_MESSAGE,
  NO_SECRET_KEY_ERROR,
  OTHER_WORKSPACE_MESSAGE,
  pendingSave,
  renamedConnection,
  savingTracker,
  someConnections,
} from './trackers-fixtures.ts';
import {
  CHECKING_WITH_LINEAR,
  KEEP_KEY_HINT,
  LINEAR_KEY_HINT,
  NO_SECRET_KEY_MESSAGE,
  SAVE,
  SAVING,
} from './trackers-view.ts';

const [acme] = someConnections;

const meta = {
  component: EditTrackerDialog,
  args: {
    connection: acme ?? renamedConnection,
    secretKey: true,
    saveTracker: fn(
      savingTracker({ status: 'saved', connection: renamedConnection }),
    ),
    onSaved: fn(),
    onMissing: fn(),
    onClose: fn(),
  },
} satisfies Meta<typeof EditTrackerDialog>;

export default meta;

type Story = StoryObj<typeof meta>;

const FIELDS = ['Name', 'Default team', 'API key'];

async function replace(
  canvasElement: HTMLElement,
  label: string,
  value: string,
): Promise<void> {
  const input = within(canvasElement).getByLabelText(label);
  await userEvent.clear(input);
  if (value !== '') await userEvent.type(input, value);
}

async function save(canvasElement: HTMLElement): Promise<void> {
  await userEvent.click(
    within(canvasElement).getByRole('button', { name: SAVE }),
  );
}

async function expectAboveTheButtons(
  canvasElement: HTMLElement,
  message: string,
): Promise<void> {
  await waitFor(() =>
    expect(
      canvasElement.querySelector('.fd-invite-form-error'),
    ).toHaveTextContent(message),
  );
  for (const label of FIELDS) {
    await expect(within(canvasElement).getByLabelText(label)).toHaveAttribute(
      'aria-invalid',
      'false',
    );
  }
}

export const NothingChanged: Story = {
  name: 'Edit: filled from the row, Save disabled with nothing changed',
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    const dialog = canvas.getByRole('dialog', { name: 'Edit acme' });
    await expect(dialog).toHaveAccessibleDescription(LINEAR_KEY_HINT);
    const name = canvas.getByLabelText('Name');
    await waitFor(() => expect(name).toHaveFocus());
    await expect(name).toHaveValue('acme');
    await expect(canvas.getByLabelText('Default team')).toHaveValue('ENG');
    const key = canvas.getByLabelText('API key');
    await expect(key).toHaveValue('');
    await expect(key).toHaveAccessibleDescription(KEEP_KEY_HINT);
    await expect(key).toBeEnabled();
    const button = canvas.getByRole('button', { name: SAVE });
    await expect(button).toBeDisabled();
    await userEvent.type(name, '  ');
    await replace(canvasElement, 'Default team', 'eng');
    await userEvent.type(key, '   ');
    await expect(button).toBeDisabled();
    await userEvent.type(key, 'lin_api_new');
    await expect(button).toBeEnabled();
    await expect(args.saveTracker).not.toHaveBeenCalled();
  },
};

export const RenameSaving: Story = {
  name: 'Edit: a rename alone reads Saving…, one request',
  args: { saveTracker: fn(pendingSave()) },
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    await replace(canvasElement, 'Name', 'Zeta');
    await replace(canvasElement, 'Default team', 'eng');
    await save(canvasElement);
    const saving = await canvas.findByRole('button', { name: SAVING });
    await expect(saving).toBeDisabled();
    for (const label of FIELDS) {
      await expect(canvas.getByLabelText(label)).toHaveAttribute('readonly');
    }
    await userEvent.type(canvas.getByLabelText('Name'), '{Enter}');
    await expect(args.saveTracker).toHaveBeenCalledTimes(1);
    await expect(args.saveTracker).toHaveBeenCalledWith(2, { name: 'Zeta' });
  },
};

export const TeamChecking: Story = {
  name: 'Edit: a change of team reads Checking with Linear…',
  args: { saveTracker: fn(pendingSave()) },
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    await replace(canvasElement, 'Default team', 'ops');
    await save(canvasElement);
    await expect(
      await canvas.findByRole('button', { name: CHECKING_WITH_LINEAR }),
    ).toBeDisabled();
    await expect(args.saveTracker).toHaveBeenCalledWith(2, { team: 'ops' });
  },
};

export const Saved: Story = {
  name: 'Edit: saved, the key emptied',
  play: async ({ canvasElement, args }) => {
    await replace(canvasElement, 'Name', 'Zeta');
    await userEvent.type(
      within(canvasElement).getByLabelText('API key'),
      'lin_api_new',
    );
    await save(canvasElement);
    await waitFor(() =>
      expect(args.onSaved).toHaveBeenCalledWith(renamedConnection),
    );
    await expect(args.saveTracker).toHaveBeenCalledWith(2, {
      name: 'Zeta',
      token: 'lin_api_new',
    });
    await expect(within(canvasElement).getByLabelText('API key')).toHaveValue(
      '',
    );
  },
};

export const RemovedMeanwhile: Story = {
  name: 'Edit: a 404 tells the page the connection is gone',
  args: { saveTracker: fn(savingTracker({ status: 'missing' })) },
  play: async ({ canvasElement, args }) => {
    await replace(canvasElement, 'Name', 'Zeta');
    await save(canvasElement);
    await waitFor(() => expect(args.onMissing).toHaveBeenCalledTimes(1));
    await expect(args.onSaved).not.toHaveBeenCalled();
  },
};

export const DefaultTeamInUse: Story = {
  name: 'Edit: DEFAULT_TEAM_IN_USE above the buttons',
  args: {
    saveTracker: fn(
      savingTracker({ status: 'failed', message: DEFAULT_TEAM_IN_USE_MESSAGE }),
    ),
  },
  play: async ({ canvasElement, args }) => {
    await replace(canvasElement, 'Default team', 'OPS');
    await save(canvasElement);
    await expectAboveTheButtons(canvasElement, DEFAULT_TEAM_IN_USE_MESSAGE);
    await expect(
      within(canvasElement).getByLabelText('Default team'),
    ).toHaveValue('OPS');
    await expect(args.onSaved).not.toHaveBeenCalled();
  },
};

export const OtherWorkspace: Story = {
  name: 'Edit: OTHER_WORKSPACE above the buttons, the key kept',
  args: {
    saveTracker: fn(
      savingTracker({ status: 'failed', message: OTHER_WORKSPACE_MESSAGE }),
    ),
  },
  play: async ({ canvasElement }) => {
    const key = within(canvasElement).getByLabelText('API key');
    await userEvent.type(key, 'lin_api_other');
    await save(canvasElement);
    await expectAboveTheButtons(canvasElement, OTHER_WORKSPACE_MESSAGE);
    await expect(key).toHaveValue('lin_api_other');
  },
};

export const NameTaken: Story = {
  name: 'Edit: NAME_TAKEN under Name, with the focus',
  args: {
    saveTracker: fn(
      savingTracker({
        status: 'invalid',
        field: 'name',
        message: 'Another connection is already named Support desk.',
      }),
    ),
  },
  play: async ({ canvasElement }) => {
    await replace(canvasElement, 'Name', 'support desk');
    await save(canvasElement);
    const name = within(canvasElement).getByLabelText('Name');
    await waitFor(() =>
      expect(name).toHaveAccessibleDescription(
        'Another connection is already named Support desk.',
      ),
    );
    await expect(name).toHaveFocus();
    await expect(name).toHaveValue('support desk');
  },
};

export const KeyUnreadable: Story = {
  name: 'Edit: KEY_UNREADABLE under API key, with the focus',
  args: {
    saveTracker: fn(
      savingTracker({
        status: 'invalid',
        field: 'token',
        message: 'The API key cannot be decrypted: set it again.',
      }),
    ),
  },
  play: async ({ canvasElement }) => {
    await replace(canvasElement, 'Default team', 'OPS');
    await save(canvasElement);
    const key = within(canvasElement).getByLabelText('API key');
    await waitFor(() =>
      expect(key).toHaveAccessibleDescription(
        `${KEEP_KEY_HINT} The API key cannot be decrypted: set it again.`,
      ),
    );
    await expect(key).toHaveFocus();
  },
};

export const WithoutSecretKey: Story = {
  name: 'Edit without the secret key: the key disabled, a rename saves',
  args: { secretKey: false },
  play: async ({ canvasElement, args }) => {
    const key = within(canvasElement).getByLabelText('API key');
    await expect(key).toBeDisabled();
    await expect(key).toHaveAccessibleDescription(NO_SECRET_KEY_MESSAGE);
    await replace(canvasElement, 'Name', 'Zeta');
    await save(canvasElement);
    await waitFor(() =>
      expect(args.onSaved).toHaveBeenCalledWith(renamedConnection),
    );
    await expect(args.saveTracker).toHaveBeenCalledWith(2, { name: 'Zeta' });
  },
};

export const WithoutSecretKeyTeamChange: Story = {
  name: 'Edit without the secret key: a change of team answers NO_SECRET_KEY',
  args: {
    secretKey: false,
    saveTracker: fn(
      savingTracker({ status: 'failed', message: NO_SECRET_KEY_ERROR }),
    ),
  },
  play: async ({ canvasElement }) => {
    await replace(canvasElement, 'Default team', 'OPS');
    await save(canvasElement);
    await expectAboveTheButtons(canvasElement, NO_SECRET_KEY_ERROR);
  },
};
