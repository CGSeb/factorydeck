import type { Meta, StoryObj } from '@storybook/react-vite';
import { createRef } from 'react';
import { expect, fn, mocked, userEvent, waitFor, within } from 'storybook/test';
import { DATABASE_UNREACHABLE } from './auth-api.ts';
import {
  type MotionTimer,
  MotionTimerContext,
  heldMotionTimer,
} from './components/motion-timer.ts';
import { NotificationsSection } from './NotificationsSection.tsx';
import type { TestOutcome } from './webhooks-api.ts';
import { SENT_MS } from './webhooks-view.ts';
import {
  WEBHOOKS_NOW,
  heldAnswer,
  loadOf,
  removeOf,
  testOf,
  threeKinds,
  webhookList,
  addOf,
  editOf,
  opsHook,
  teamChannel,
} from './webhooks-fixtures.ts';

const sentTimer = heldMotionTimer();
const delays: number[] = [];
const recordedTimer: MotionTimer = (ms, done) => {
  delays.push(ms);
  return sentTimer.timer(ms, done);
};

const meta = {
  title: 'NotificationsSection/Send test',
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

function resultOf(canvasElement: HTMLElement, name: string): HTMLElement {
  const row = within(canvasElement)
    .getByRole('button', { name: `Send test ${name}` })
    .closest('li');
  const result = row?.querySelector<HTMLElement>('.fd-webhook-test');
  if (result == null) throw new Error(`No test result for ${name}`);
  return result;
}

async function expectResultUnderButtons(
  button: HTMLElement,
  result: HTMLElement,
): Promise<void> {
  await expect(result).toHaveAttribute('aria-live', 'polite');
  await expect(result.closest('.fd-webhook-buttons')).toBeNull();
  await expect(button.parentElement).toHaveClass('fd-webhook-buttons');
  await expect(button.parentElement?.nextElementSibling).toBe(result);
}

async function sendTest(canvasElement: HTMLElement, name: string) {
  const canvas = within(canvasElement);
  const button = await canvas.findByRole('button', {
    name: `Send test ${name}`,
  });
  await userEvent.click(button);
  return button;
}

const success = heldAnswer<TestOutcome>();

export const Success: Story = {
  name: 'Send test: Sending…, then Sent for 5 seconds and the list read again',
  args: { testWebhook: fn(success.wait) },
  play: async ({ args, canvasElement }) => {
    const canvas = within(canvasElement);
    const button = await sendTest(canvasElement, 'Team channel');
    await expect(button).toHaveTextContent('Sending…');
    await expect(button).toBeDisabled();
    await expect(
      canvas.getByRole('button', { name: 'Remove Team channel' }),
    ).toBeEnabled();
    await expect(args.testWebhook).toHaveBeenCalledWith(1, 1);
    await expect(args.loadWebhooks).toHaveBeenCalledTimes(1);
    delays.length = 0;
    success.answer({ status: 'sent' });
    const result = resultOf(canvasElement, 'Team channel');
    await waitFor(async () => {
      await expect(result).toHaveTextContent('Sent');
    });
    await expect(result).toHaveAttribute('data-tone', 'success');
    await expectResultUnderButtons(button, result);
    await expect(button).toHaveTextContent('Send test');
    await expect(button).toBeEnabled();
    await waitFor(async () => {
      await expect(args.loadWebhooks).toHaveBeenCalledTimes(2);
    });
    await expect(delays).toEqual([SENT_MS]);
    await expect(SENT_MS).toBe(5000);
    sentTimer.release();
    await waitFor(async () => {
      await expect(result.textContent).toBe('');
    });
  },
};

export const Refused: Story = {
  name: 'Send test: the channel refused, Failed until the next Send test',
  args: { testWebhook: fn(testOf({ status: 'refused', error: 'HTTP 404' })) },
  play: async ({ args, canvasElement }) => {
    await sendTest(canvasElement, 'Ops hook');
    const result = resultOf(canvasElement, 'Ops hook');
    await waitFor(async () => {
      await expect(result).toHaveTextContent('Failed: HTTP 404');
    });
    await expect(result).toHaveAttribute('data-tone', 'danger');
    await waitFor(async () => {
      await expect(args.loadWebhooks).toHaveBeenCalledTimes(2);
    });
    sentTimer.release();
    await expect(result).toHaveTextContent('Failed: HTTP 404');
    mocked(args.testWebhook).mockImplementation(testOf({ status: 'sent' }));
    await sendTest(canvasElement, 'Ops hook');
    await waitFor(async () => {
      await expect(result).toHaveTextContent('Sent');
    });
  },
};

export const Unreachable: Story = {
  name: 'Send test: the database is unreachable',
  args: {
    testWebhook: fn(
      testOf({ status: 'failed', message: DATABASE_UNREACHABLE }),
    ),
  },
  play: async ({ canvasElement }) => {
    await sendTest(canvasElement, 'Team channel');
    const result = resultOf(canvasElement, 'Team channel');
    await waitFor(async () => {
      await expect(result).toHaveTextContent(DATABASE_UNREACHABLE);
    });
    await expect(result).toHaveAttribute('data-tone', 'danger');
  },
};

export const Removed: Story = {
  name: 'Send test: a 404 keeps the row and its message, no list read',
  args: { testWebhook: fn(testOf({ status: 'missing' })) },
  play: async ({ args, canvasElement }) => {
    await sendTest(canvasElement, 'Release room');
    const result = resultOf(canvasElement, 'Release room');
    await waitFor(async () => {
      await expect(result).toHaveTextContent('This webhook was removed.');
    });
    await expect(args.loadWebhooks).toHaveBeenCalledTimes(1);
    await expect(
      within(canvasElement).getByRole('button', {
        name: 'Remove Release room',
      }),
    ).toBeEnabled();
  },
};
