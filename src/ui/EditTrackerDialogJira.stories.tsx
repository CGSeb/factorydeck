import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, userEvent, waitFor, within } from 'storybook/test';
import { EditTrackerDialog } from './EditTrackerDialog.tsx';
import {
  JIRA_DEFAULT_PROJECT_IN_USE_MESSAGE,
  NO_SECRET_KEY_ERROR,
  jiraConnection,
  pendingSave,
  savingTracker,
} from './trackers-fixtures.ts';
import {
  CHECKING_WITH_JIRA,
  JIRA_TOKEN_HINT,
  KEEP_TOKEN_HINT,
  KIND,
  NO_SECRET_KEY_MESSAGE,
  SAVE,
  SAVING,
} from './trackers-view.ts';

const meta = {
  component: EditTrackerDialog,
  title: 'EditTrackerDialog/Jira',
  args: {
    connection: jiraConnection,
    secretKey: true,
    saveTracker: fn(
      savingTracker({ status: 'saved', connection: jiraConnection }),
    ),
    onSaved: fn(),
    onMissing: fn(),
    onClose: fn(),
  },
} satisfies Meta<typeof EditTrackerDialog>;

export default meta;

type Story = StoryObj<typeof meta>;

const FIELDS = ['Name', 'Email', 'Default project', 'API token'];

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

async function expectSiteAsText(canvasElement: HTMLElement): Promise<void> {
  const canvas = within(canvasElement);
  const dialog = canvas.getByRole('dialog', { name: 'Edit Jira desk' });
  await expect(dialog).toHaveAccessibleDescription(
    `${JIRA_TOKEN_HINT} Site: acme.atlassian.net`,
  );
  const site = canvas.getByText('Site: acme.atlassian.net');
  await expect(site).toHaveClass('fd-dialog-text');
  await expect(site).not.toHaveAttribute('tabindex');
  await expect(canvas.queryByRole('combobox', { name: KIND })).toBeNull();
  await expect(canvas.queryByLabelText('Site')).toBeNull();
  await expect(
    [...dialog.querySelectorAll('label')].map((label) => label.textContent),
  ).toEqual(FIELDS);
  const email = canvas.getByLabelText('Email');
  await expect(email).toHaveAttribute('type', 'email');
  await expect(email).toHaveAttribute('autocomplete', 'off');
}

export const NothingChanged: Story = {
  name: 'Jira edit: the site as text, Save disabled with nothing changed',
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    await expectSiteAsText(canvasElement);
    const name = canvas.getByLabelText('Name');
    await waitFor(() => expect(name).toHaveFocus());
    await expect(name).toHaveValue('Jira desk');
    const email = canvas.getByLabelText('Email');
    await expect(email).toHaveValue('ada@example.com');
    await expect(canvas.getByLabelText('Default project')).toHaveValue('ABC');
    const token = canvas.getByLabelText('API token');
    await expect(token).toHaveValue('');
    await expect(token).toHaveAccessibleDescription(KEEP_TOKEN_HINT);
    const button = canvas.getByRole('button', { name: SAVE });
    await expect(button).toBeDisabled();
    await replace(canvasElement, 'Email', ' Ada@Example.COM ');
    await replace(canvasElement, 'Default project', 'abc');
    await userEvent.type(token, '   ');
    await expect(button).toBeDisabled();
    await expect(args.saveTracker).not.toHaveBeenCalled();
  },
};

export const EmailChecking: Story = {
  name: 'Jira edit: a change of email reads Checking with Jira…',
  args: { saveTracker: fn(pendingSave()) },
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    await replace(canvasElement, 'Email', 'Bob@example.com');
    await save(canvasElement);
    await expect(
      await canvas.findByRole('button', { name: CHECKING_WITH_JIRA }),
    ).toBeDisabled();
    for (const label of FIELDS) {
      await expect(canvas.getByLabelText(label)).toHaveAttribute('readonly');
    }
    await expect(args.saveTracker).toHaveBeenCalledTimes(1);
    await expect(args.saveTracker).toHaveBeenCalledWith(4, {
      email: 'Bob@example.com',
    });
  },
};

export const DefaultProjectInUse: Story = {
  name: 'Jira edit: DEFAULT_TEAM_IN_USE above the buttons',
  args: {
    saveTracker: fn(
      savingTracker({
        status: 'failed',
        message: JIRA_DEFAULT_PROJECT_IN_USE_MESSAGE,
      }),
    ),
  },
  play: async ({ canvasElement, args }) => {
    await replace(canvasElement, 'Default project', 'OPS');
    await save(canvasElement);
    await expectAboveTheButtons(
      canvasElement,
      JIRA_DEFAULT_PROJECT_IN_USE_MESSAGE,
    );
    await expect(
      within(canvasElement).getByLabelText('Default project'),
    ).toHaveValue('OPS');
    await expect(args.onSaved).not.toHaveBeenCalled();
  },
};

export const WithoutSecretKey: Story = {
  name: 'Jira edit without the secret key: the token disabled, a rename saves',
  args: {
    secretKey: false,
    saveTracker: fn(
      savingTracker({ status: 'failed', message: NO_SECRET_KEY_ERROR }),
    ),
  },
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    const token = canvas.getByLabelText('API token');
    await expect(token).toBeDisabled();
    await expect(token).toHaveAccessibleDescription(NO_SECRET_KEY_MESSAGE);
    await replace(canvasElement, 'Email', 'bob@example.com');
    await save(canvasElement);
    await expectAboveTheButtons(canvasElement, NO_SECRET_KEY_ERROR);
    await expect(args.saveTracker).toHaveBeenCalledWith(4, {
      email: 'bob@example.com',
    });
  },
};

export const RenameSaving: Story = {
  name: 'Jira edit: a rename alone reads Saving…',
  args: { secretKey: false, saveTracker: fn(pendingSave()) },
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    await replace(canvasElement, 'Name', 'Desk');
    await save(canvasElement);
    await expect(
      await canvas.findByRole('button', { name: SAVING }),
    ).toBeDisabled();
    await expect(args.saveTracker).toHaveBeenCalledWith(4, { name: 'Desk' });
  },
};

export const TokenUnreadable: Story = {
  name: 'Jira edit: KEY_UNREADABLE under API token',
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
    await replace(canvasElement, 'Default project', 'OPS');
    await save(canvasElement);
    const token = within(canvasElement).getByLabelText('API token');
    await waitFor(() =>
      expect(token).toHaveAccessibleDescription(
        `${KEEP_TOKEN_HINT} The API key cannot be decrypted: set it again.`,
      ),
    );
    await expect(token).toHaveFocus();
  },
};

export const SiteRefused: Story = {
  name: 'Jira edit: a refusal on the site shows above the buttons',
  args: {
    saveTracker: fn(
      savingTracker({
        status: 'invalid',
        field: 'site',
        message: 'The site of a connection cannot change',
      }),
    ),
  },
  play: async ({ canvasElement }) => {
    await replace(canvasElement, 'Name', 'Desk');
    await save(canvasElement);
    await expectAboveTheButtons(
      canvasElement,
      'The site of a connection cannot change',
    );
  },
};
