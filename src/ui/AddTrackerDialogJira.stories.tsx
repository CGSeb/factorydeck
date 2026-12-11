import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, userEvent, waitFor, within } from 'storybook/test';
import { AddTrackerDialog } from './AddTrackerDialog.tsx';
import type { TrackerField } from './trackers-api.ts';
import {
  JIRA_INPUT,
  addedJiraConnection,
  addingTracker,
  pendingAdd,
} from './trackers-fixtures.ts';
import {
  ADD_CONNECTION,
  CHECKING_WITH_JIRA,
  JIRA_TOKEN_HINT,
  KIND,
  LINEAR_KEY_HINT,
  SAVE,
} from './trackers-view.ts';

const meta = {
  component: AddTrackerDialog,
  title: 'AddTrackerDialog/Jira',
  args: {
    addTracker: fn(
      addingTracker({ status: 'added', connection: addedJiraConnection }),
    ),
    onAdded: fn(),
    onClose: fn(),
  },
} satisfies Meta<typeof AddTrackerDialog>;

export default meta;

type Story = StoryObj<typeof meta>;

const LABELS = {
  name: 'Name',
  site: 'Site',
  email: 'Email',
  team: 'Default project',
  token: 'API token',
} as const satisfies Record<TrackerField, string>;

function kindOption(
  canvasElement: HTMLElement,
  label: 'Linear' | 'Jira',
): HTMLElement {
  return within(
    within(canvasElement).getByRole('group', { name: KIND }),
  ).getByRole('button', { name: label });
}

async function chooseJira(canvasElement: HTMLElement): Promise<void> {
  await userEvent.click(kindOption(canvasElement, 'Jira'));
  await within(canvasElement).findByLabelText(LABELS.site);
}

async function fill(canvasElement: HTMLElement): Promise<void> {
  const canvas = within(canvasElement);
  for (const field of ['name', 'site', 'email', 'team', 'token'] as const) {
    await userEvent.type(
      canvas.getByLabelText(LABELS[field]),
      JIRA_INPUT[field],
    );
  }
}

async function fillAndSave(canvasElement: HTMLElement): Promise<void> {
  await chooseJira(canvasElement);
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
  const input = within(canvasElement).getByLabelText(LABELS[field]);
  await waitFor(() => expect(input).toHaveAccessibleDescription(message));
  await expect(input).toHaveAttribute('aria-invalid', 'true');
  await expect(input).toHaveFocus();
}

async function expectFieldsKept(canvasElement: HTMLElement): Promise<void> {
  const canvas = within(canvasElement);
  for (const field of ['name', 'site', 'email', 'team', 'token'] as const) {
    await expect(canvas.getByLabelText(LABELS[field])).toHaveValue(
      JIRA_INPUT[field],
    );
  }
  await expect(kindOption(canvasElement, 'Jira')).toHaveAttribute(
    'aria-pressed',
    'true',
  );
}

function refusedWith(field: TrackerField, message: string): Partial<Story> {
  return {
    args: {
      addTracker: fn(addingTracker({ status: 'invalid', field, message })),
    },
    play: async ({ canvasElement, args }) => {
      await fillAndSave(canvasElement);
      await expectUnder(canvasElement, field, message);
      await expectFieldsKept(canvasElement);
      await expect(args.onAdded).not.toHaveBeenCalled();
    },
  };
}

async function expectJiraAttributes(canvasElement: HTMLElement): Promise<void> {
  const canvas = within(canvasElement);
  const site = canvas.getByLabelText(LABELS.site);
  await expect(site).toHaveAttribute('placeholder', 'acme.atlassian.net');
  await expect(site).toHaveAttribute('autocomplete', 'off');
  await expect(site).toHaveAttribute('spellcheck', 'false');
  const email = canvas.getByLabelText(LABELS.email);
  await expect(email).toHaveAttribute('type', 'email');
  await expect(email).toHaveAttribute('autocomplete', 'off');
  await expect(email).not.toHaveAttribute('placeholder');
  await expect(canvas.getByLabelText(LABELS.team)).toHaveAttribute(
    'placeholder',
    'ABC',
  );
  const token = canvas.getByLabelText(LABELS.token);
  await expect(token).toHaveAttribute('type', 'password');
  await expect(token).toHaveAttribute('autocomplete', 'new-password');
  for (const label of Object.values(LABELS)) {
    await expect(canvas.getByLabelText(label)).toHaveValue('');
  }
}

async function expectJiraLayout(dialog: HTMLElement): Promise<void> {
  await expect(
    [...dialog.querySelectorAll('label')].map((label) => label.textContent),
  ).toEqual(Object.values(LABELS));
  await expect(
    [...dialog.querySelectorAll('.fd-tracker-fields > .fd-setup-field')].map(
      (field) => field.classList.contains('fd-tracker-field-wide'),
    ),
  ).toEqual([false, false, false, false, true]);
  await expect(
    [
      ...dialog.querySelectorAll(
        '.fd-tracker-fields > .fd-setup-field.fd-fade',
      ),
    ].map((field) => field.querySelector('label')?.textContent),
  ).toEqual(['Site', 'Email', 'Default project', 'API token']);
  await expect(
    dialog.querySelector(
      `#${CSS.escape(dialog.getAttribute('aria-describedby') ?? '')}`,
    ),
  ).toHaveClass('fd-fade');
}

export const JiraEmpty: Story = {
  name: 'Jira chosen: five empty fields, Save once all are filled',
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    const dialog = canvas.getByRole('dialog', { name: ADD_CONNECTION });
    await waitFor(() =>
      expect(kindOption(canvasElement, 'Linear')).toHaveFocus(),
    );
    await chooseJira(canvasElement);
    await expect(kindOption(canvasElement, 'Jira')).toHaveFocus();
    await expect(kindOption(canvasElement, 'Jira')).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    await expect(dialog).toHaveAccessibleDescription(JIRA_TOKEN_HINT);
    await expectJiraLayout(dialog);
    await expectJiraAttributes(canvasElement);
    const token = canvas.getByLabelText(LABELS.token);
    const save = canvas.getByRole('button', { name: SAVE });
    await expect(save).toBeDisabled();
    await fill(canvasElement);
    await userEvent.clear(token);
    await userEvent.type(token, '  ');
    await expect(save).toBeDisabled();
    await userEvent.type(token, JIRA_INPUT.token);
    await expect(save).toBeEnabled();
    await expect(args.addTracker).not.toHaveBeenCalled();
  },
};

export const BackToLinear: Story = {
  name: 'Kind switched back to Linear: the name kept, the rest emptied',
  args: {
    addTracker: fn(
      addingTracker({
        status: 'invalid',
        field: 'token',
        message: 'Jira refused this email and API token.',
      }),
    ),
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await fillAndSave(canvasElement);
    await expectUnder(
      canvasElement,
      'token',
      'Jira refused this email and API token.',
    );
    await userEvent.click(kindOption(canvasElement, 'Linear'));
    await expect(kindOption(canvasElement, 'Linear')).toHaveFocus();
    await expect(canvas.getByRole('dialog')).toHaveAccessibleDescription(
      LINEAR_KEY_HINT,
    );
    await expect(canvas.queryByLabelText(LABELS.site)).toBeNull();
    await expect(canvas.queryByLabelText(LABELS.email)).toBeNull();
    await expect(canvas.getByLabelText('Name')).toHaveValue(JIRA_INPUT.name);
    await expect(canvas.getByLabelText('Default team')).toHaveValue('');
    const key = canvas.getByLabelText('API key');
    await expect(key).toHaveValue('');
    await expect(key).toHaveAttribute('aria-invalid', 'false');
    await expect(canvas.queryByText(/Jira refused/)).toBeNull();
  },
};

export const JiraChecking: Story = {
  name: 'Jira add checking: Checking with Jira…, the kind disabled',
  args: { addTracker: fn(pendingAdd()) },
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    await fillAndSave(canvasElement);
    await expect(
      await canvas.findByRole('button', { name: CHECKING_WITH_JIRA }),
    ).toBeDisabled();
    await expect(kindOption(canvasElement, 'Linear')).toBeDisabled();
    await expect(kindOption(canvasElement, 'Jira')).toBeDisabled();
    for (const label of Object.values(LABELS)) {
      await expect(canvas.getByLabelText(label)).toHaveAttribute('readonly');
    }
    await userEvent.type(canvas.getByLabelText(LABELS.token), '{Enter}');
    await expect(args.addTracker).toHaveBeenCalledTimes(1);
    await expect(args.addTracker).toHaveBeenCalledWith(JIRA_INPUT);
    await expectFieldsKept(canvasElement);
  },
};

export const RefusedToken: Story = {
  name: 'Jira BAD_TOKEN: under API token',
  ...refusedWith('token', 'Jira refused this email and API token.'),
};

export const UnknownProject: Story = {
  name: 'Jira NO_TEAM: under Default project',
  ...refusedWith('team', 'Jira has no project ABC that this account can read.'),
};

export const RefusedSite: Story = {
  name: 'Jira site refused: under Site',
  ...refusedWith(
    'site',
    'Site must be a Jira Cloud site, such as acme.atlassian.net',
  ),
};

export const RefusedEmail: Story = {
  name: 'Jira email refused: under Email',
  ...refusedWith('email', 'Email must have one @ with text on both sides'),
};

export const RateLimited: Story = {
  name: 'Jira RATE_LIMITED: above the buttons',
  args: {
    addTracker: fn(
      addingTracker({
        status: 'failed',
        message: "Jira's rate limit is reached; try again in a few minutes.",
      }),
    ),
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await fillAndSave(canvasElement);
    await waitFor(() =>
      expect(
        canvasElement.querySelector('.fd-invite-form-error'),
      ).toHaveTextContent(
        "Jira's rate limit is reached; try again in a few minutes.",
      ),
    );
    for (const label of Object.values(LABELS)) {
      await expect(canvas.getByLabelText(label)).toHaveAttribute(
        'aria-invalid',
        'false',
      );
    }
    await expectFieldsKept(canvasElement);
  },
};
