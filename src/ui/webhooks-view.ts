import {
  EVENTS,
  type NotificationEvent,
  type Webhook,
  type WebhookKind,
} from '../notifications/types.ts';
import { formatAgo } from './format.ts';

export const NOTIFICATIONS = 'Notifications';
export const NOTIFICATIONS_TEXT =
  'Post factory events to Slack, Discord or any JSON webhook. Each webhook chooses its events.';
export const NO_LINKS =
  'Messages carry no link to FactoryDeck: set FACTORYDECK_PUBLIC_URL on the server.';
export const NO_SECRET_KEY =
  'Set FACTORYDECK_SECRET_KEY on the server to add or change webhook URLs.';
export const NO_WEBHOOK = 'No webhook yet.';
export const OFF = 'Off';
export const SEND_TEST = 'Send test';
export const SENDING = 'Sending…';
export const SENT = 'Sent';
export const REMOVE = 'Remove';
export const WEBHOOK_REMOVED = 'This webhook was removed.';
export const NEVER_SENT = 'No message sent yet.';
export const SENT_MS = 5000;
export const REMOVE_WEBHOOK_TEXT =
  'FactoryDeck stops posting to this channel. Messages not sent yet are dropped.';

const KIND_LABELS: Readonly<Record<WebhookKind, string>> = {
  slack: 'Slack',
  discord: 'Discord',
  generic: 'Generic webhook',
};

const EVENT_LABELS: Readonly<Record<NotificationEvent, string>> = {
  'job-failed': 'Job failed',
  merged: 'Pull request merged',
  'merge-refused': 'Merge refused',
  waiting: 'Waiting for a person',
};

export function kindLabel(kind: WebhookKind): string {
  return KIND_LABELS[kind];
}

export function eventsText(events: readonly NotificationEvent[]): string {
  return EVENTS.filter((event) => events.includes(event))
    .map((event) => EVENT_LABELS[event])
    .join(', ');
}

export function webhookRowKey(id: number): string {
  return `webhook-${String(id)}`;
}

export type DeliveryLine =
  | { tone: 'muted'; text: string }
  | { tone: 'normal' | 'danger'; before: string; at: string; after: string };

function failureLater(webhook: Webhook): boolean {
  const { lastSuccessAt, lastFailureAt } = webhook;
  if (lastFailureAt === null) return false;
  if (lastSuccessAt === null) return true;
  return Date.parse(lastFailureAt) >= Date.parse(lastSuccessAt);
}

export function deliveryLine(webhook: Webhook): DeliveryLine {
  const { lastSuccessAt, lastFailureAt, lastFailure } = webhook;
  if (failureLater(webhook) && lastFailureAt !== null) {
    return {
      tone: 'danger',
      before: 'Last delivery failed',
      at: lastFailureAt,
      after:
        lastFailure === null || lastFailure === '' ? '' : `: ${lastFailure}`,
    };
  }
  if (lastSuccessAt !== null) {
    return {
      tone: 'normal',
      before: 'Last sent',
      at: lastSuccessAt,
      after: '',
    };
  }
  return { tone: 'muted', text: NEVER_SENT };
}

export function deliveryText(line: DeliveryLine, now: Date): string {
  if (line.tone === 'muted') return line.text;
  return `${line.before} ${formatAgo(line.at, now)}${line.after}`;
}
