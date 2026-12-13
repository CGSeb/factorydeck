import {
  EVENTS,
  KINDS,
  type NotificationEvent,
  type Webhook,
  type WebhookKind,
} from '../notifications/types.ts';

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

export const ADD_WEBHOOK = 'Add webhook';
export const EDIT = 'Edit';
export const SAVE_WEBHOOK = 'Save webhook';
export const SAVING_WEBHOOK = 'Saving…';
export const SAVED_WEBHOOK = 'Saved';
export const SAVED_WEBHOOK_MS = 3000;
export const CANCEL = 'Cancel';
export const KIND = 'Kind';
export const NAME = 'Name';
export const URL_LABEL = 'URL';
export const EVENTS_LEGEND = 'Events';
export const ENABLED = 'Enabled';
export const NAME_HINT =
  'Shown in FactoryDeck only, for example #factory-alerts.';
export const ENABLED_HINT =
  'Turning it off or removing an event drops its messages not sent yet.';
export const KEEP_URL = 'Leave empty to keep the current URL';
export const NEW_URL_CLEARS =
  'A new URL clears the last sent and failed times.';
export const AT_MOST_TEN = 'A project has at most 10 webhooks.';
export const LEAVE_WEBHOOK = 'Leave without saving the webhook?';
export const WEBHOOK_LOST = 'Your changes to the webhook are lost.';

const URL_HINTS: Readonly<Record<WebhookKind, string>> = {
  slack:
    'In Slack: create an app in your workspace (api.slack.com/apps), turn on Incoming Webhooks, add one to the channel and copy its URL. Private channels work.',
  discord:
    'In Discord: channel settings → Integrations → Webhooks → New Webhook → Copy Webhook URL. Needs the Manage Webhooks permission.',
  generic: 'FactoryDeck sends a JSON POST to this URL for each event.',
};

export function urlHintOf(kind: WebhookKind): string {
  return URL_HINTS[kind];
}

export function eventLabel(event: NotificationEvent): string {
  return EVENT_LABELS[event];
}

export const KIND_OPTIONS: readonly { value: WebhookKind; label: string }[] =
  KINDS.map((kind) => ({ value: kind, label: KIND_LABELS[kind] }));
