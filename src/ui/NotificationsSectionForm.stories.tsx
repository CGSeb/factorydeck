import type { Meta, StoryObj } from '@storybook/react-vite';
import { createRef } from 'react';
import { expect, fn, userEvent, waitFor, within } from 'storybook/test';
import {
  type MotionTimer,
  MotionTimerContext,
  heldMotionTimer,
} from './components/motion-timer.ts';
import { NotificationsSection } from './NotificationsSection.tsx';
import type {
  SaveWebhookOutcome,
  Webhook,
  WebhookEdits,
  WebhookInput,
} from './webhooks-api.ts';
import {
  WEBHOOKS_NOW,
  addOf,
  editOf,
  heldAnswer,
  loadOf,
  opsHook,
  removeOf,
  teamChannel,
  testOf,
  threeKinds,
  webhookList,
} from './webhooks-fixtures.ts';
import { SAVED_WEBHOOK_MS, urlHintOf } from './webhooks-view.ts';

const motion = heldMotionTimer();
const delays: number[] = [];
const recordedTimer: MotionTimer = (ms, done) => {
  delays.push(ms);
  return motion.timer(ms, done);
};

const meta = {
  title: 'NotificationsSection/Add and edit',
  component: NotificationsSection,
  args: {
    project: { id: 1, name: 'Billing' },
    refreshSeconds: 3600,
    titleRef: createRef<HTMLHeadingElement>(),
    now: WEBHOOKS_NOW,
    loadWebhooks: fn(loadOf(webhookList(threeKinds))),
    testWebhook: fn(testOf({ status: 'sent' })),
    removeWebhook: fn(removeOf({ status: 'removed' })),
    addWebhook: fn(addOf({ status: 'saved', webhook: opsHook })),
    editWebhook: fn(editOf({ status: 'saved', webhook: teamChannel })),
  },
  decorators: [
    (Story) => (
      <MotionTimerContext value={recordedTimer}>
        <Story />
      </MotionTimerContext>
    ),
  ],
} satisfies Meta<typeof NotificationsSection>;

export default meta;

type Story = StoryObj<typeof meta>;

async function listed(canvasElement: HTMLElement) {
  const canvas = within(canvasElement);
  await canvas.findByRole('list', { name: 'Webhooks' });
  return canvas;
}

function rowOf(canvasElement: HTMLElement, name: string): HTMLElement {
  const row = [
    ...canvasElement.querySelectorAll<HTMLElement>('li.fd-webhook'),
  ].find(
    (item) => item.querySelector('.fd-webhook-name')?.textContent === name,
  );
  if (row === undefined) throw new Error(`No row ${name}`);
  return row;
}

const alerts: Webhook = {
  ...opsHook,
  id: 4,
  kind: 'generic',
  name: 'Alerts',
  urlHint: 'alerts.test/…/hook',
  events: ['job-failed', 'merged', 'waiting'],
  lastSuccessAt: null,
  lastFailureAt: null,
  lastFailure: null,
};

const adding = heldAnswer<SaveWebhookOutcome, [number, WebhookInput]>();

type Canvas = Awaited<ReturnType<typeof listed>>;

async function expectOneFormOpen(canvas: Canvas, other: string) {
  await expect(
    canvas.queryByRole('button', { name: 'Add webhook' }),
  ).toBeNull();
  await expect(
    canvas.getByRole('button', { name: `Edit ${other}` }),
  ).toBeDisabled();
  await expect(
    canvas.getByRole('button', { name: `Send test ${other}` }),
  ).toBeEnabled();
  await expect(
    canvas.getByRole('button', { name: `Remove ${other}` }),
  ).toBeEnabled();
}

async function fillGeneric(canvas: Canvas) {
  const save = canvas.getByRole('button', { name: 'Save webhook' });
  await expect(save).toBeDisabled();
  await userEvent.click(canvas.getByRole('combobox', { name: 'Kind' }));
  await userEvent.click(
    canvas.getByRole('option', { name: 'Generic webhook' }),
  );
  await userEvent.type(
    canvas.getByRole('textbox', { name: 'Name' }),
    ' Alerts ',
  );
  await expect(save).toBeDisabled();
  const url = canvas.getByRole('textbox', { name: 'URL' });
  await expect(url).toHaveAccessibleDescription(urlHintOf('generic'));
  await userEvent.type(url, 'http://alerts.test/hook');
  await userEvent.click(canvas.getByLabelText('Merge refused'));
  await expect(save).toBeEnabled();
  return save;
}

async function expectSaving(canvas: Canvas) {
  await expect(canvas.getByRole('button', { name: 'Saving…' })).toBeDisabled();
  await expect(canvas.getByRole('button', { name: 'Cancel' })).toBeDisabled();
  await expect(canvas.getByRole('textbox', { name: 'Name' })).toBeEnabled();
}

async function expectSaved(
  canvasElement: HTMLElement,
  canvas: Canvas,
  name: string,
) {
  const edit = await canvas.findByRole('button', { name: `Edit ${name}` });
  await waitFor(async () => {
    await expect(edit).toHaveFocus();
  });
  await expect(canvas.queryByRole('textbox', { name: 'Name' })).toBeNull();
  const row = rowOf(canvasElement, name);
  await expect(row.querySelector('.fd-webhook-test')).toHaveTextContent(
    'Saved',
  );
  return row;
}

export const Add: Story = {
  name: 'Add: the form under the list, Saving…, then the row fades in with Saved',
  args: { addWebhook: fn(adding.wait) },
  play: async ({ args, canvasElement }) => {
    const canvas = await listed(canvasElement);
    await userEvent.click(canvas.getByRole('button', { name: 'Add webhook' }));
    await expect(canvas.getByRole('combobox', { name: 'Kind' })).toHaveFocus();
    await expectOneFormOpen(canvas, 'Team channel');
    await userEvent.click(await fillGeneric(canvas));
    await expect(args.addWebhook).toHaveBeenCalledWith(1, {
      kind: 'generic',
      name: 'Alerts',
      url: 'http://alerts.test/hook',
      events: ['job-failed', 'merged', 'waiting'],
      enabled: true,
    });
    await expectSaving(canvas);
    delays.length = 0;
    adding.answer({ status: 'saved', webhook: alerts });
    const row = await expectSaved(canvasElement, canvas, 'Alerts');
    await expect(row).toHaveClass('fd-row-arrive');
    await expect(delays).toContain(SAVED_WEBHOOK_MS);
    motion.release();
    await waitFor(async () => {
      await expect(row.querySelector('.fd-webhook-test')).toHaveTextContent('');
    });
    await expect(row).not.toHaveClass('fd-row-arrive');
    await expect(
      canvas.getByRole('button', { name: 'Add webhook' }),
    ).toBeEnabled();
  },
};

const editing = heldAnswer<
  SaveWebhookOutcome,
  [number, number, WebhookEdits]
>();

export const Edit: Story = {
  name: 'Edit: the form in place of the row, only the changed fields, then Saved',
  args: { editWebhook: fn(editing.wait) },
  play: async ({ args, canvasElement }) => {
    const canvas = await listed(canvasElement);
    await userEvent.click(
      canvas.getByRole('button', { name: 'Edit Team channel' }),
    );
    const name = canvas.getByRole('textbox', { name: 'Name' });
    await expect(name).toHaveFocus();
    await expect(() => rowOf(canvasElement, 'Team channel')).toThrow();
    await expectOneFormOpen(canvas, 'Ops hook');
    const save = canvas.getByRole('button', { name: 'Save webhook' });
    await expect(save).toBeDisabled();
    await userEvent.type(name, '  ');
    await expect(save).toBeDisabled();
    await userEvent.clear(name);
    await userEvent.type(name, 'Team room{Enter}');
    await expect(args.editWebhook).toHaveBeenCalledWith(1, 1, {
      name: 'Team room',
    });
    await expectSaving(canvas);
    await userEvent.type(name, ' later');
    editing.answer({
      status: 'saved',
      webhook: { ...teamChannel, name: 'Team room' },
    });
    const row = await expectSaved(canvasElement, canvas, 'Team room');
    await expect(row).not.toHaveClass('fd-row-arrive');
    motion.release();
  },
};

export const Cancel: Story = {
  name: 'Cancel: drops the edits and gives the focus back to the button that opened the form',
  play: async ({ args, canvasElement }) => {
    const canvas = await listed(canvasElement);
    await userEvent.click(canvas.getByRole('button', { name: 'Add webhook' }));
    await userEvent.type(
      canvas.getByRole('textbox', { name: 'Name' }),
      'Draft',
    );
    await userEvent.click(canvas.getByRole('button', { name: 'Cancel' }));
    const add = canvas.getByRole('button', { name: 'Add webhook' });
    await waitFor(async () => {
      await expect(add).toHaveFocus();
    });
    await userEvent.click(add);
    await expect(canvas.getByRole('textbox', { name: 'Name' })).toHaveValue('');
    await userEvent.click(canvas.getByRole('button', { name: 'Cancel' }));
    await userEvent.click(
      canvas.getByRole('button', { name: 'Edit Ops hook' }),
    );
    await userEvent.click(canvas.getByLabelText('Enabled'));
    await userEvent.click(canvas.getByRole('button', { name: 'Cancel' }));
    const edit = canvas.getByRole('button', { name: 'Edit Ops hook' });
    await waitFor(async () => {
      await expect(edit).toHaveFocus();
    });
    await expect(rowOf(canvasElement, 'Ops hook')).not.toHaveTextContent('Off');
    await expect(args.addWebhook).not.toHaveBeenCalled();
    await expect(args.editWebhook).not.toHaveBeenCalled();
  },
};

export const KindKeepsUrl: Story = {
  name: 'Changing Kind keeps the URL, swaps the hint and clears the URL error',
  args: {
    addWebhook: fn(
      addOf({
        status: 'invalid',
        field: 'url',
        message:
          'Use a Slack incoming webhook URL, like https://hooks.slack.com/services/…',
      }),
    ),
  },
  play: async ({ canvasElement }) => {
    const canvas = await listed(canvasElement);
    await userEvent.click(canvas.getByRole('button', { name: 'Add webhook' }));
    await userEvent.type(canvas.getByRole('textbox', { name: 'Name' }), 'A');
    const url = canvas.getByRole('textbox', { name: 'URL' });
    await userEvent.type(url, 'https://discord.com/api/webhooks/1/a');
    await userEvent.click(canvas.getByRole('button', { name: 'Save webhook' }));
    await waitFor(async () => {
      await expect(url).toHaveFocus();
    });
    await expect(url).toHaveAttribute('aria-invalid', 'true');
    await userEvent.click(canvas.getByRole('combobox', { name: 'Kind' }));
    await userEvent.click(canvas.getByRole('option', { name: 'Discord' }));
    await expect(url).toHaveValue('https://discord.com/api/webhooks/1/a');
    await expect(url).toHaveAttribute('aria-invalid', 'false');
    await expect(url).toHaveAccessibleDescription(urlHintOf('discord'));
  },
};
