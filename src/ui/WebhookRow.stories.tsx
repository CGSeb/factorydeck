import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, userEvent, within } from 'storybook/test';
import { WebhookRow } from './WebhookRow.tsx';
import {
  WEBHOOKS_NOW,
  opsHook,
  releaseRoom,
  teamChannel,
} from './webhooks-fixtures.ts';

const meta = {
  component: WebhookRow,
  args: {
    webhook: teamChannel,
    now: WEBHOOKS_NOW,
    canTest: true,
    test: undefined,
    onTest: fn(),
    canEdit: true,
    onEdit: fn(),
    onRemove: fn(),
  },
  decorators: [
    (Story) => (
      <ul className="fd-webhooks" aria-label="Webhooks">
        <Story />
      </ul>
    ),
  ],
} satisfies Meta<typeof WebhookRow>;

export default meta;

type Story = StoryObj<typeof meta>;

function delivery(canvasElement: HTMLElement): Element | null {
  return canvasElement.querySelector('.fd-webhook-delivery');
}

export const Sent: Story = {
  name: 'Slack, last sent: the time in a tooltip',
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText('Team channel').tagName).toBe('STRONG');
    await expect(canvas.getByText('Slack')).toBeVisible();
    await expect(
      canvas.getByText('https://hooks.slack.com/…/a1b2').tagName,
    ).toBe('CODE');
    await expect(
      canvas.getByText('Job failed, Pull request merged'),
    ).toBeVisible();
    await expect(canvas.queryByText('Off')).toBeNull();
    await expect(delivery(canvasElement)).toHaveTextContent(
      /^Last sent 3 min ago$/,
    );
    const ago = canvas.getByText('3 min ago');
    await expect(ago.tagName).toBe('TIME');
    await expect(ago).toHaveAttribute('dateTime', teamChannel.lastSuccessAt);
    await expect(ago).toHaveAttribute('title');
    await userEvent.click(
      canvas.getByRole('button', { name: 'Send test Team channel' }),
    );
    await expect(args.onTest).toHaveBeenCalledWith(teamChannel);
    await userEvent.click(
      canvas.getByRole('button', { name: 'Remove Team channel' }),
    );
    await expect(args.onRemove).toHaveBeenCalledWith(teamChannel);
  },
};

export const OffNeverSent: Story = {
  name: 'Discord, off and never sent',
  args: { webhook: releaseRoom },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText('Off')).toHaveClass('fd-webhook-off');
    await expect(canvas.getByText('No message sent yet.')).toHaveAttribute(
      'data-tone',
      'muted',
    );
  },
};

export const FailedLater: Story = {
  name: 'Generic, failed after its last success',
  args: { webhook: opsHook },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText('Generic webhook')).toBeVisible();
    await expect(delivery(canvasElement)).toHaveTextContent(
      /^Last delivery failed 2 d ago: HTTP 500$/,
    );
    const ago = canvas.getByText('2 d ago');
    await expect(ago.tagName).toBe('TIME');
    await expect(ago).toHaveAttribute('dateTime', opsHook.lastFailureAt);
    await expect(ago).toHaveAttribute('title');
  },
};

export const Sending: Story = {
  name: 'Sending…: Send test disabled, Remove enabled',
  args: { test: { state: 'sending', seq: 1 } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const button = canvas.getByRole('button', {
      name: 'Send test Team channel',
    });
    await expect(button).toBeDisabled();
    await expect(button).toHaveTextContent('Sending…');
    await expect(
      canvas.getByRole('button', { name: 'Remove Team channel' }),
    ).toBeEnabled();
  },
};

export const TestFailed: Story = {
  name: 'Test failed: the message beside Send test',
  args: { test: { state: 'failed', seq: 1, message: 'Failed: HTTP 404' } },
  play: async ({ canvasElement }) => {
    const result = canvasElement.querySelector('.fd-webhook-test');
    await expect(result).toHaveTextContent('Failed: HTTP 404');
    await expect(result).toHaveAttribute('data-tone', 'danger');
  },
};

export const NoKey: Story = {
  name: 'Without a secret key: Send test disabled',
  args: { canTest: false },
  play: async ({ canvasElement }) => {
    await expect(
      within(canvasElement).getByRole('button', {
        name: 'Send test Team channel',
      }),
    ).toBeDisabled();
  },
};
