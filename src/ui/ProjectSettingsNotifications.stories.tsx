import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, userEvent, waitFor, within } from 'storybook/test';
import { DATABASE_UNREACHABLE } from './auth-api.ts';
import {
  MotionTimerContext,
  heldMotionTimer,
} from './components/motion-timer.ts';
import {
  SETTINGS_PATH,
  listOf,
  pendingAutomation,
  withAutomation,
} from './automation-story.ts';
import { pendingSave } from './projects-list-fixtures.ts';
import { ProjectSettingsPage } from './ProjectSettingsPage.tsx';
import { memoryDataRouter } from './story-router.ts';
import type { RemoveWebhookOutcome } from './webhooks-api.ts';
import {
  heldAnswer,
  loadOf,
  removeOf,
  testOf,
  threeKinds,
  webhookList,
} from './webhooks-fixtures.ts';
import { REMOVE_WEBHOOK_TEXT } from './webhooks-view.ts';

const meta = {
  title: 'ProjectSettingsPage/Notifications',
  component: ProjectSettingsPage,
  args: {
    loadProjects: listOf(() => withAutomation({})),
    saveProject: pendingSave(),
    saveAutomation: pendingAutomation(),
    loadWebhooks: fn(loadOf(webhookList(threeKinds))),
    testWebhook: fn(testOf({ status: 'sent' })),
    removeWebhook: fn(removeOf({ status: 'removed' })),
  },
  decorators: [
    (Story) =>
      memoryDataRouter(SETTINGS_PATH, [
        { path: '/projects/:slug', element: <Story /> },
        { path: '/projects', element: <p>Project list</p> },
      ]),
  ],
} satisfies Meta<typeof ProjectSettingsPage>;

export default meta;

type Story = StoryObj<typeof meta>;

async function section(canvasElement: HTMLElement) {
  const canvas = within(canvasElement);
  await canvas.findByRole('list', { name: 'Webhooks' });
  return canvas;
}

function rowNames(canvasElement: HTMLElement): string[] {
  return [
    ...canvasElement.querySelectorAll(
      'li.fd-webhook:not([data-leaving]) .fd-webhook-name',
    ),
  ].map((name) => name.textContent);
}

export const AfterAutomation: Story = {
  name: 'Notifications: the last card, after Automation',
  play: async ({ args, canvasElement }) => {
    const canvas = await section(canvasElement);
    await expect(
      canvas.getAllByRole('heading', { level: 2 }).map((h) => h.textContent),
    ).toEqual(['General', 'Automation', 'Notifications']);
    await expect(args.loadWebhooks).toHaveBeenCalledWith(1);
  },
};

const removing = heldAnswer<RemoveWebhookOutcome>();
const fading = heldMotionTimer();

export const Remove: Story = {
  name: 'Remove: confirm, Removing…, the row goes and the focus moves to the title',
  args: { removeWebhook: fn(removing.wait) },
  decorators: [
    (Story) => (
      <MotionTimerContext value={fading.timer}>
        <Story />
      </MotionTimerContext>
    ),
  ],
  play: async ({ args, canvasElement }) => {
    const canvas = await section(canvasElement);
    await userEvent.click(
      canvas.getByRole('button', { name: 'Remove Release room' }),
    );
    const dialog = await canvas.findByRole('dialog', {
      name: 'Remove Release room?',
    });
    await expect(dialog).toHaveTextContent(REMOVE_WEBHOOK_TEXT);
    const dialogCanvas = within(dialog);
    await expect(
      dialogCanvas.getByRole('button', { name: 'Cancel' }),
    ).toHaveFocus();
    await userEvent.click(dialogCanvas.getByRole('button', { name: 'Remove' }));
    const confirm = dialogCanvas.getByRole('button', { name: 'Removing…' });
    await expect(confirm).toBeDisabled();
    await expect(args.removeWebhook).toHaveBeenCalledWith(1, 2);
    removing.answer({ status: 'removed' });
    await waitFor(async () => {
      await expect(canvas.queryByRole('dialog')).toBeNull();
    });
    await expect(rowNames(canvasElement)).toEqual(['Team channel', 'Ops hook']);
    await waitFor(async () => {
      await expect(
        canvas.getByRole('heading', { level: 1, name: 'Billing' }),
      ).toHaveFocus();
    });
    const ghost = await waitFor(() => {
      const leaving = canvasElement.querySelector(
        'li.fd-webhook[data-leaving]',
      );
      if (leaving === null) throw new Error('No fading row');
      return leaving;
    });
    await expect(ghost).toHaveClass('fd-row-leave');
    await expect(ghost).toHaveAttribute('aria-hidden', 'true');
    await expect(ghost).toHaveTextContent(/^Release room/);
    fading.release();
    await waitFor(async () => {
      await expect(
        canvasElement.querySelector('li.fd-webhook[data-leaving]'),
      ).toBeNull();
    });
  },
};

export const RemoveCancelled: Story = {
  name: 'Remove: Cancel closes the dialog and removes nothing',
  play: async ({ args, canvasElement }) => {
    const canvas = await section(canvasElement);
    const button = canvas.getByRole('button', { name: 'Remove Ops hook' });
    await userEvent.click(button);
    const dialog = await canvas.findByRole('dialog');
    await userEvent.click(
      within(dialog).getByRole('button', { name: 'Cancel' }),
    );
    await waitFor(async () => {
      await expect(canvas.queryByRole('dialog')).toBeNull();
    });
    await expect(button).toHaveFocus();
    await expect(args.removeWebhook).not.toHaveBeenCalled();
    await expect(rowNames(canvasElement)).toHaveLength(3);
  },
};

export const RemoveFailed: Story = {
  name: 'Remove: a failure keeps the dialog open with its message',
  args: {
    removeWebhook: fn(
      removeOf({ status: 'failed', message: DATABASE_UNREACHABLE }),
    ),
  },
  play: async ({ canvasElement }) => {
    const canvas = await section(canvasElement);
    await userEvent.click(
      canvas.getByRole('button', { name: 'Remove Team channel' }),
    );
    const dialog = await canvas.findByRole('dialog');
    await userEvent.click(
      within(dialog).getByRole('button', { name: 'Remove' }),
    );
    await expect(await within(dialog).findByRole('alert')).toHaveTextContent(
      DATABASE_UNREACHABLE,
    );
    await expect(
      within(dialog).getByRole('button', { name: 'Remove' }),
    ).toBeEnabled();
    await expect(rowNames(canvasElement)).toHaveLength(3);
  },
};

export const RemoveFocusElsewhere: Story = {
  name: 'Remove: the focus stays where the person put it',
  args: { removeWebhook: fn(removing.wait) },
  play: async ({ canvasElement }) => {
    const canvas = await section(canvasElement);
    await userEvent.click(
      canvas.getByRole('button', { name: 'Remove Ops hook' }),
    );
    const dialog = await canvas.findByRole('dialog');
    await userEvent.click(
      within(dialog).getByRole('button', { name: 'Remove' }),
    );
    await userEvent.click(
      within(dialog).getByRole('button', { name: 'Cancel' }),
    );
    const other = canvas.getByRole('button', {
      name: 'Send test Team channel',
    });
    other.focus();
    removing.answer({ status: 'removed' });
    await waitFor(async () => {
      await expect(rowNames(canvasElement)).toHaveLength(2);
    });
    await expect(other).toHaveFocus();
  },
};
