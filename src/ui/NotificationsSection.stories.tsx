import type { Meta, StoryObj } from '@storybook/react-vite';
import { createRef } from 'react';
import { expect, fn, waitFor, within } from 'storybook/test';
import { DATABASE_UNREACHABLE, SERVER_UNREACHABLE } from './auth-api.ts';
import { NotificationsSection } from './NotificationsSection.tsx';
import { heldAfterFirst, storyGate } from './story-gate.ts';
import {
  WEBHOOKS_NOW,
  loadOf,
  pendingLoad,
  teamChannel,
  removeOf,
  testOf,
  threeKinds,
  webhookList,
  addOf,
  editOf,
  opsHook,
} from './webhooks-fixtures.ts';
import {
  NOTIFICATIONS_TEXT,
  NO_LINKS,
  NO_SECRET_KEY,
  NO_WEBHOOK,
} from './webhooks-view.ts';

const meta = {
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
} satisfies Meta<typeof NotificationsSection>;

export default meta;

type Story = StoryObj<typeof meta>;

function rowsOf(canvasElement: HTMLElement): HTMLElement[] {
  return [...canvasElement.querySelectorAll<HTMLElement>('li.fd-webhook')];
}

async function listed(canvasElement: HTMLElement) {
  const canvas = within(canvasElement);
  await canvas.findByRole('list', { name: 'Webhooks' });
  return canvas;
}

export const Loading: Story = {
  name: 'Loading: the description, then Loading…',
  args: { loadWebhooks: fn(pendingLoad()) },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(
      canvas.getByRole('heading', { level: 2, name: 'Notifications' }),
    ).toBeVisible();
    await expect(canvas.getByText(NOTIFICATIONS_TEXT)).toBeVisible();
    await expect(canvas.getByText('Loading…')).toBeVisible();
  },
};

export const ThreeKinds: Story = {
  name: 'List: Slack, Discord off and never sent, generic failed later',
  play: async ({ canvasElement }) => {
    await listed(canvasElement);
    const rows = rowsOf(canvasElement);
    await expect(rows.map((row) => row.textContent)).toEqual([
      expect.stringMatching(
        /^Team channelSlackhttps:\/\/hooks\.slack\.com\/…\/a1b2Job failed, Pull request mergedLast sent 3 min ago/,
      ),
      expect.stringMatching(
        /^Release roomDiscordhttps:\/\/discord\.com\/…\/c3d4Pull request merged, Merge refused, Waiting for a personOffNo message sent yet\./,
      ),
      expect.stringMatching(
        /^Ops hookGeneric webhookhttp:\/\/ops\.example\/…\/e5f6Job failed, Pull request merged, Merge refused, Waiting for a personLast delivery failed 2 d ago: HTTP 500/,
      ),
    ]);
    const [sent, never, failed] = rows.map((row) =>
      row.querySelector('.fd-webhook-delivery'),
    );
    await expect(sent).toHaveAttribute('aria-live', 'polite');
    await expect(sent?.querySelector('time[title]')).not.toBeNull();
    await expect(never).toHaveAttribute('data-tone', 'muted');
    await expect(failed).toHaveAttribute('data-tone', 'danger');
    const canvas = within(canvasElement);
    for (const name of ['Team channel', 'Release room', 'Ops hook']) {
      await expect(
        canvas.getByRole('button', { name: `Send test ${name}` }),
      ).toBeEnabled();
      await expect(
        canvas.getByRole('button', { name: `Remove ${name}` }),
      ).toBeEnabled();
    }
    await expect(canvas.queryByText(NO_LINKS)).toBeNull();
    await expect(canvas.queryByText(NO_SECRET_KEY)).toBeNull();
  },
};

export const NoWebhook: Story = {
  name: 'No webhook yet',
  args: { loadWebhooks: fn(loadOf(webhookList([]))) },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(await canvas.findByText(NO_WEBHOOK)).toBeVisible();
    await expect(canvas.queryByRole('list')).toBeNull();
  },
};

export const NoPublicUrl: Story = {
  name: 'No public URL: the warning line under the description',
  args: { loadWebhooks: fn(loadOf(webhookList(threeKinds, { links: false }))) },
  play: async ({ canvasElement }) => {
    const canvas = await listed(canvasElement);
    const warning = canvas.getByText(NO_LINKS);
    await expect(warning).toHaveClass('fd-notifications-warning');
    await expect(
      canvas.getByRole('button', { name: 'Send test Team channel' }),
    ).toBeEnabled();
  },
};

export const NoSecretKey: Story = {
  name: 'No secret key: the warning line, every Send test disabled',
  args: {
    loadWebhooks: fn(loadOf(webhookList(threeKinds, { secretKey: false }))),
  },
  play: async ({ canvasElement }) => {
    const canvas = await listed(canvasElement);
    await expect(canvas.getByText(NO_SECRET_KEY)).toHaveClass(
      'fd-notifications-warning',
    );
    const tests = canvas.getAllByRole('button', { name: /^Send test / });
    await expect(tests).toHaveLength(3);
    for (const button of tests) await expect(button).toBeDisabled();
    await expect(
      canvas.getByRole('button', { name: 'Remove Ops hook' }),
    ).toBeEnabled();
  },
};

export const LoadFailed: Story = {
  name: 'Load failure without a list: the database message',
  args: {
    loadWebhooks: fn(
      loadOf({ status: 'failed', message: DATABASE_UNREACHABLE }),
    ),
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(await canvas.findByRole('alert')).toHaveTextContent(
      DATABASE_UNREACHABLE,
    );
    await expect(canvas.queryByText('Loading…')).toBeNull();
    await expect(canvas.queryByRole('list')).toBeNull();
  },
};

export const ProjectGone: Story = {
  name: 'Load failure: the project is gone',
  args: { loadWebhooks: fn(loadOf({ status: 'missing' })) },
  play: async ({ canvasElement }) => {
    await expect(
      await within(canvasElement).findByRole('alert'),
    ).toHaveTextContent('Billing is no longer in FactoryDeck.');
  },
};

const failingGate = storyGate();

export const FailureKeepsList: Story = {
  name: 'Load failure with a list: the message above the last list',
  args: {
    refreshSeconds: 1,
    loadWebhooks: fn(
      heldAfterFirst(failingGate, (call: number, _project: number) =>
        call === 1
          ? webhookList(threeKinds, { links: false })
          : { status: 'failed' as const, message: SERVER_UNREACHABLE },
      ),
    ),
  },
  play: async ({ canvasElement }) => {
    const canvas = await listed(canvasElement);
    await expect(canvas.queryByRole('alert')).toBeNull();
    failingGate.open();
    const alert = await canvas.findByRole('alert');
    await expect(alert).toHaveTextContent(SERVER_UNREACHABLE);
    await expect(rowsOf(canvasElement)).toHaveLength(3);
    const order = [
      canvas.getByText(NOTIFICATIONS_TEXT),
      canvas.getByText(NO_LINKS),
      alert,
      canvas.getByRole('list', { name: 'Webhooks' }),
    ];
    for (const [index, element] of order.slice(1).entries()) {
      await expect(
        order[index]?.compareDocumentPosition(element) ??
          Node.DOCUMENT_POSITION_PRECEDING,
      ).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
    }
  },
};

const refreshGate = storyGate();

export const RefreshShowsNewValues: Story = {
  name: 'Refresh: new values show in the rows, dropped rows go at once',
  args: {
    refreshSeconds: 1,
    loadWebhooks: fn(
      heldAfterFirst(refreshGate, (call: number, _project: number) =>
        webhookList(
          call === 1
            ? threeKinds
            : [{ ...teamChannel, name: 'Team room', enabled: false }],
        ),
      ),
    ),
  },
  play: async ({ canvasElement }) => {
    await listed(canvasElement);
    await expect(rowsOf(canvasElement)).toHaveLength(3);
    refreshGate.open();
    await waitFor(async () => {
      await expect(
        canvasElement.querySelectorAll('li.fd-webhook'),
      ).toHaveLength(1);
    });
    await expect(rowsOf(canvasElement)[0]).toHaveTextContent(/^Team room/);
    await expect(rowsOf(canvasElement)[0]).toHaveTextContent('Off');
    await expect(canvasElement.querySelector('[data-leaving]')).toBeNull();
  },
};

export const Narrow: Story = {
  name: 'Narrow, 375 px: the parts of a row stack, the buttons wrap',
  decorators: [
    (Story) => (
      <div style={{ width: '375px', maxWidth: '100%' }}>
        <Story />
      </div>
    ),
  ],
  play: async ({ canvasElement }) => {
    const canvas = await listed(canvasElement);
    await expect(rowsOf(canvasElement)).toHaveLength(3);
    await expect(
      canvas.getByRole('button', { name: 'Send test Ops hook' }),
    ).toBeVisible();
  },
};
