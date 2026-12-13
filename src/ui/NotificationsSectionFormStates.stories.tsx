import type { Meta, StoryObj } from '@storybook/react-vite';
import { createRef } from 'react';
import { expect, fn, userEvent, waitFor, within } from 'storybook/test';
import { DATABASE_UNREACHABLE, SERVER_UNREACHABLE } from './auth-api.ts';
import {
  MotionTimerContext,
  heldMotionTimer,
} from './components/motion-timer.ts';
import { NotificationsSection } from './NotificationsSection.tsx';
import { afterRefreshes, heldAfterFirst, storyGate } from './story-gate.ts';
import {
  WEBHOOKS_NOW,
  addOf,
  editOf,
  loadOf,
  opsHook,
  removeOf,
  teamChannel,
  testOf,
  threeKinds,
  webhookList,
  webhooksOf,
} from './webhooks-fixtures.ts';
import {
  AT_MOST_TEN,
  NO_SECRET_KEY,
  WEBHOOK_REMOVED,
} from './webhooks-view.ts';

const motion = heldMotionTimer();

const meta = {
  title: 'NotificationsSection/Form states',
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
      <MotionTimerContext value={motion.timer}>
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

function besideAdd(canvasElement: HTMLElement): string[] {
  return [
    ...(canvasElement.querySelector('.fd-webhook-add')?.children ?? []),
  ].map((child) => child.textContent);
}

export const TenWebhooks: Story = {
  name: '10 webhooks: Add webhook disabled, the limit line beside it',
  args: { loadWebhooks: fn(loadOf(webhookList(webhooksOf(10)))) },
  play: async ({ canvasElement }) => {
    const canvas = await listed(canvasElement);
    await expect(
      canvas.getByRole('button', { name: 'Add webhook' }),
    ).toBeDisabled();
    await expect(besideAdd(canvasElement)).toEqual([
      'Add webhook',
      AT_MOST_TEN,
    ]);
  },
};

export const TenWithoutKey: Story = {
  name: '10 webhooks without a secret key: the limit line is still the only one beside Add webhook',
  args: {
    loadWebhooks: fn(loadOf(webhookList(webhooksOf(10), { secretKey: false }))),
  },
  play: async ({ canvasElement }) => {
    const canvas = await listed(canvasElement);
    await expect(canvas.getByText(NO_SECRET_KEY)).toBeVisible();
    await expect(besideAdd(canvasElement)).toEqual([
      'Add webhook',
      AT_MOST_TEN,
    ]);
  },
};

export const NoSecretKey: Story = {
  name: 'No secret key: Add webhook disabled, the URL of the edit form disabled',
  args: {
    loadWebhooks: fn(loadOf(webhookList(threeKinds, { secretKey: false }))),
  },
  play: async ({ canvasElement }) => {
    const canvas = await listed(canvasElement);
    await expect(
      canvas.getByRole('button', { name: 'Add webhook' }),
    ).toBeDisabled();
    await expect(besideAdd(canvasElement)).toEqual(['Add webhook']);
    await userEvent.click(
      canvas.getByRole('button', { name: 'Edit Ops hook' }),
    );
    await expect(canvas.getByRole('textbox', { name: 'URL' })).toBeDisabled();
    await userEvent.click(canvas.getByLabelText('Enabled'));
    await expect(
      canvas.getByRole('button', { name: 'Save webhook' }),
    ).toBeEnabled();
  },
};

export const NoWebhookYet: Story = {
  name: 'No webhook yet: Add webhook under the empty text',
  args: { loadWebhooks: fn(loadOf(webhookList([]))) },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const add = await canvas.findByRole('button', { name: 'Add webhook' });
    const empty = canvas.getByText('No webhook yet.');
    await expect(empty.compareDocumentPosition(add)).toBe(
      Node.DOCUMENT_POSITION_FOLLOWING,
    );
  },
};

async function failedAdd(canvasElement: HTMLElement) {
  const canvas = await listed(canvasElement);
  await userEvent.click(canvas.getByRole('button', { name: 'Add webhook' }));
  await userEvent.type(canvas.getByRole('textbox', { name: 'Name' }), 'A');
  await userEvent.type(
    canvas.getByRole('textbox', { name: 'URL' }),
    'https://hooks.slack.com/services/a',
  );
  await userEvent.click(canvas.getByRole('button', { name: 'Save webhook' }));
  return canvas;
}

export const AddRefused: Story = {
  name: 'Add: a 409 shows its message under the buttons, the edits stay',
  args: {
    addWebhook: fn(
      addOf({ status: 'failed', message: 'A project has at most 10 webhooks' }),
    ),
  },
  play: async ({ canvasElement }) => {
    const canvas = await failedAdd(canvasElement);
    await expect(
      await canvas.findByText('A project has at most 10 webhooks'),
    ).toBeVisible();
    await expect(canvas.getByRole('textbox', { name: 'Name' })).toHaveValue(
      'A',
    );
    await expect(
      canvas.getByRole('button', { name: 'Save webhook' }),
    ).toBeEnabled();
  },
};

export const AddProjectGone: Story = {
  name: 'Add: a 404 says the project is no longer in FactoryDeck',
  args: { addWebhook: fn(addOf({ status: 'missing' })) },
  play: async ({ canvasElement }) => {
    const canvas = await failedAdd(canvasElement);
    await expect(
      await canvas.findByText('Billing is no longer in FactoryDeck.'),
    ).toBeVisible();
  },
};

export const AddUnreachable: Story = {
  name: 'Add: the unreachable database, then no answer',
  args: {
    addWebhook: fn(addOf({ status: 'failed', message: DATABASE_UNREACHABLE })),
  },
  play: async ({ args, canvasElement }) => {
    const canvas = await failedAdd(canvasElement);
    await expect(await canvas.findByText(DATABASE_UNREACHABLE)).toBeVisible();
    args.addWebhook.mockImplementation(
      addOf({ status: 'failed', message: SERVER_UNREACHABLE }),
    );
    await userEvent.click(canvas.getByRole('button', { name: 'Save webhook' }));
    await expect(await canvas.findByText(SERVER_UNREACHABLE)).toBeVisible();
  },
};

const goneGate = storyGate();

export const EditGone: Story = {
  name: 'Edit: a 404 says the webhook was removed, reads the list again, and the form stays until Cancel',
  args: {
    editWebhook: fn(editOf({ status: 'missing' })),
    loadWebhooks: fn(
      heldAfterFirst(goneGate, (call: number, _project: number) =>
        webhookList(call === 1 ? threeKinds : threeKinds.slice(1)),
      ),
    ),
  },
  play: async ({ args, canvasElement }) => {
    const canvas = await listed(canvasElement);
    await userEvent.click(
      canvas.getByRole('button', { name: 'Edit Team channel' }),
    );
    await userEvent.click(canvas.getByLabelText('Enabled'));
    await userEvent.click(canvas.getByRole('button', { name: 'Save webhook' }));
    await expect(await canvas.findByText(WEBHOOK_REMOVED)).toBeVisible();
    await waitFor(async () => {
      await expect(args.loadWebhooks).toHaveBeenCalledTimes(2);
    });
    goneGate.open();
    await waitFor(async () => {
      await expect(
        canvas.getByRole('button', { name: 'Save webhook' }),
      ).toBeDisabled();
    });
    await expect(canvas.getByText(WEBHOOK_REMOVED)).toBeVisible();
    await expect(canvas.getByLabelText('Enabled')).not.toBeChecked();
    await userEvent.click(canvas.getByRole('button', { name: 'Cancel' }));
    const add = canvas.getByRole('button', { name: 'Add webhook' });
    await waitFor(async () => {
      await expect(add).toHaveFocus();
    });
  },
};

const refreshGate = storyGate();

export const RefreshKeepsForm: Story = {
  name: 'Refresh: rows show new values, the open form stays, its URL follows the secret key',
  args: {
    refreshSeconds: 1,
    loadWebhooks: fn(
      heldAfterFirst(refreshGate, (call: number, _project: number) =>
        webhookList(
          call === 1
            ? threeKinds
            : [
                { ...teamChannel, name: 'Team room' },
                threeKinds[1] ?? opsHook,
                opsHook,
              ],
          { secretKey: call === 1 },
        ),
      ),
    ),
  },
  play: async ({ args, canvasElement }) => {
    const canvas = await listed(canvasElement);
    await userEvent.click(
      canvas.getByRole('button', { name: 'Edit Ops hook' }),
    );
    const name = canvas.getByRole('textbox', { name: 'Name' });
    await userEvent.type(name, ' 2');
    await expect(canvas.getByRole('textbox', { name: 'URL' })).toBeEnabled();
    refreshGate.open();
    await afterRefreshes([args.loadWebhooks], 1);
    await waitFor(async () => {
      await expect(canvas.getByRole('textbox', { name: 'URL' })).toBeDisabled();
    });
    await expect(name).toHaveValue('Ops hook 2');
    await expect(
      canvas.getByRole('button', { name: 'Edit Team room' }),
    ).toBeDisabled();
  },
};

export const SavedClearsFailed: Story = {
  name: 'A save replaces the Failed: of Send test with Saved',
  args: {
    testWebhook: fn(testOf({ status: 'refused', error: 'HTTP 404' })),
  },
  play: async ({ canvasElement }) => {
    const canvas = await listed(canvasElement);
    await userEvent.click(
      canvas.getByRole('button', { name: 'Send test Team channel' }),
    );
    await expect(await canvas.findByText('Failed: HTTP 404')).toBeVisible();
    await userEvent.click(
      canvas.getByRole('button', { name: 'Edit Team channel' }),
    );
    await userEvent.click(canvas.getByLabelText('Enabled'));
    await userEvent.click(canvas.getByRole('button', { name: 'Save webhook' }));
    await expect(await canvas.findByText('Saved')).toBeVisible();
    await expect(canvas.queryByText('Failed: HTTP 404')).toBeNull();
    motion.release();
  },
};

export const Narrow: Story = {
  name: 'Narrow, 375 px: the add form takes the full width',
  decorators: [
    (Story) => (
      <div style={{ width: '375px', maxWidth: '100%' }}>
        <Story />
      </div>
    ),
  ],
  play: async ({ canvasElement }) => {
    const canvas = await listed(canvasElement);
    await userEvent.click(canvas.getByRole('button', { name: 'Add webhook' }));
    await expect(canvas.getByRole('textbox', { name: 'URL' })).toBeVisible();
    await expect(
      canvas.getByRole('button', { name: 'Save webhook' }),
    ).toBeVisible();
  },
};
