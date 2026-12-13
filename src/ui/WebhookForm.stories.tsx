import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, userEvent, within } from 'storybook/test';
import type { WebhookFormState } from './use-webhook-form.ts';
import { NEW_WEBHOOK, openedValues } from './webhook-form.ts';
import { WebhookForm } from './WebhookForm.tsx';
import { teamChannel } from './webhooks-fixtures.ts';
import {
  ENABLED_HINT,
  KEEP_URL,
  NAME_HINT,
  NEW_URL_CLEARS,
  WEBHOOK_REMOVED,
  urlHintOf,
} from './webhooks-view.ts';

const editTarget = { mode: 'edit', webhook: teamChannel, index: 0 } as const;

function formState(state: Partial<WebhookFormState> = {}): WebhookFormState {
  return {
    target: { mode: 'add' },
    values: NEW_WEBHOOK,
    errors: {},
    saving: false,
    removed: false,
    urlEnabled: true,
    changed: false,
    canSave: false,
    open: fn(),
    cancel: fn(),
    change: fn(),
    changeKind: fn(),
    save: fn(() => Promise.resolve()),
    ...state,
  };
}

const editState = formState({
  target: editTarget,
  values: openedValues(editTarget),
});

const meta = {
  component: WebhookForm,
  args: { form: formState() },
} satisfies Meta<typeof WebhookForm>;

export default meta;

type Story = StoryObj<typeof meta>;

export const AddForm: Story = {
  name: 'Add form: Slack, every event, enabled, the focus on Kind',
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const kind = canvas.getByRole('combobox', { name: 'Kind' });
    await expect(kind).toHaveFocus();
    await expect(kind).toHaveTextContent('Slack');
    const name = canvas.getByRole('textbox', { name: 'Name' });
    await expect(name).not.toHaveAttribute('maxLength');
    await expect(name).toHaveAccessibleDescription(NAME_HINT);
    const url = canvas.getByRole('textbox', { name: 'URL' });
    await expect(url).toHaveAttribute('autocomplete', 'off');
    await expect(url).toHaveAttribute('spellcheck', 'false');
    await expect(url).toHaveAccessibleDescription(urlHintOf('slack'));
    const events = canvas.getByRole('group', { name: 'Events' });
    await expect(within(events).getAllByRole('checkbox')).toHaveLength(4);
    for (const label of [
      'Job failed',
      'Pull request merged',
      'Merge refused',
      'Waiting for a person',
    ]) {
      await expect(within(events).getByLabelText(label)).toBeChecked();
    }
    const enabled = canvas.getByRole('checkbox', { name: 'Enabled' });
    await expect(enabled).toBeChecked();
    await expect(enabled).toHaveAccessibleDescription(ENABLED_HINT);
    await expect(
      canvas.getByRole('button', { name: 'Save webhook' }),
    ).toBeDisabled();
    await expect(canvas.getByRole('button', { name: 'Cancel' })).toBeEnabled();
  },
};

export const DiscordHint: Story = {
  name: 'Add form: the URL hint of Discord',
  args: { form: formState({ values: { ...NEW_WEBHOOK, kind: 'discord' } }) },
  play: async ({ canvasElement }) => {
    await expect(
      within(canvasElement).getByRole('textbox', { name: 'URL' }),
    ).toHaveAccessibleDescription(urlHintOf('discord'));
  },
};

export const EditForm: Story = {
  name: 'Edit form: Kind as text, the URL empty, the focus on Name',
  args: { form: editState },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.queryByRole('combobox')).toBeNull();
    await expect(
      canvasElement.querySelector('.fd-webhook-form-kind'),
    ).toHaveTextContent('KindSlack');
    const name = canvas.getByRole('textbox', { name: 'Name' });
    await expect(name).toHaveFocus();
    await expect(name).toHaveValue('Team channel');
    const url = canvas.getByRole('textbox', { name: 'URL' });
    await expect(url).toHaveValue('');
    await expect(url).toHaveAttribute('placeholder', KEEP_URL);
    await expect(url).toHaveAccessibleDescription(
      `${urlHintOf('slack')} ${NEW_URL_CLEARS}`,
    );
    await expect(canvas.getByLabelText('Job failed')).toBeChecked();
    await expect(canvas.getByLabelText('Merge refused')).not.toBeChecked();
  },
};

export const EditRemoved: Story = {
  name: 'Edit form whose webhook was removed: the message, Save disabled',
  args: {
    form: formState({
      ...editState,
      values: { ...editState.values, name: 'Team room' },
      removed: true,
    }),
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText(WEBHOOK_REMOVED)).toBeVisible();
    await expect(
      canvas.getByRole('button', { name: 'Save webhook' }),
    ).toBeDisabled();
    await expect(canvas.getByRole('button', { name: 'Cancel' })).toBeEnabled();
  },
};

const URL_ERROR =
  'Use a Slack incoming webhook URL, like https://hooks.slack.com/services/…';

export const UrlRefused: Story = {
  name: 'A 400 on the URL: the message under URL, which takes the focus',
  args: {
    form: formState({
      values: { ...NEW_WEBHOOK, name: 'Alerts', url: 'https://a.test' },
      errors: { field: { field: 'url', message: URL_ERROR } },
      canSave: true,
    }),
  },
  play: async ({ canvasElement }) => {
    const url = within(canvasElement).getByRole('textbox', { name: 'URL' });
    await expect(url).toHaveFocus();
    await expect(url).toHaveAttribute('aria-invalid', 'true');
    await expect(url).toHaveAccessibleDescription(
      `${urlHintOf('slack')} ${URL_ERROR}`,
    );
  },
};

export const EventsRefused: Story = {
  name: 'A 400 on the events: the message under the group, the focus on its first checkbox',
  args: {
    form: formState({
      errors: {
        field: { field: 'events', message: 'Choose at least one event' },
      },
    }),
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByLabelText('Job failed')).toHaveFocus();
    await expect(
      canvas.getByRole('group', { name: 'Events' }),
    ).toHaveAccessibleDescription('Choose at least one event');
  },
};

export const Saving: Story = {
  name: 'Saving: Saving…, Save and Cancel disabled, the fields enabled',
  args: {
    form: formState({
      values: { ...NEW_WEBHOOK, name: 'Alerts', url: 'https://a.test' },
      saving: true,
    }),
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const save = canvas.getByRole('button', { name: 'Saving…' });
    await expect(save).toBeDisabled();
    await expect(canvas.getByRole('button', { name: 'Cancel' })).toBeDisabled();
    await expect(canvas.getByRole('textbox', { name: 'Name' })).toBeEnabled();
    await expect(canvas.getByRole('textbox', { name: 'URL' })).toBeEnabled();
    await expect(canvas.getByLabelText('Pull request merged')).toBeEnabled();
  },
};

export const NoSecretKey: Story = {
  name: 'No secret key: the URL field disabled, the others still enabled',
  args: { form: formState({ ...editState, urlEnabled: false }) },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole('textbox', { name: 'URL' })).toBeDisabled();
    await expect(canvas.getByRole('textbox', { name: 'Name' })).toBeEnabled();
    await expect(
      canvas.getByRole('checkbox', { name: 'Enabled' }),
    ).toBeEnabled();
  },
};

export const EnterSaves: Story = {
  name: 'Enter in a text field saves',
  args: {
    form: formState({
      values: { ...NEW_WEBHOOK, name: 'Alerts', url: 'https://a.test' },
      canSave: true,
    }),
  },
  play: async ({ args, canvasElement }) => {
    await userEvent.type(
      within(canvasElement).getByRole('textbox', { name: 'Name' }),
      '{Enter}',
    );
    await expect(args.form.save).toHaveBeenCalled();
  },
};

export const Narrow: Story = {
  name: 'Narrow, 375 px: the fields one under the other, full width',
  args: { form: formState() },
  decorators: [
    (Story) => (
      <div
        className="fd-notifications"
        style={{ width: '375px', maxWidth: '100%' }}
      >
        <Story />
      </div>
    ),
  ],
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole('textbox', { name: 'Name' })).toBeVisible();
    await expect(
      canvas.getByRole('button', { name: 'Save webhook' }),
    ).toBeVisible();
  },
};
