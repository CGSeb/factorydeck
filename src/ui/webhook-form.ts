import {
  EVENTS,
  type NotificationEvent,
  type WebhookKind,
} from '../notifications/types.ts';
import type {
  Webhook,
  WebhookEdits,
  WebhookField,
  WebhookInput,
} from './webhooks-api.ts';

export interface WebhookFormValues {
  kind: WebhookKind;
  name: string;
  url: string;
  events: readonly NotificationEvent[];
  enabled: boolean;
}

export type WebhookFormTarget =
  { mode: 'add' } | { mode: 'edit'; webhook: Webhook; index: number };

export interface WebhookFormErrors {
  field?: { field: WebhookField; message: string } | undefined;
  form?: string | undefined;
}

export const NEW_WEBHOOK: WebhookFormValues = {
  kind: 'slack',
  name: '',
  url: '',
  events: EVENTS,
  enabled: true,
};

export function openedValues(target: WebhookFormTarget): WebhookFormValues {
  if (target.mode === 'add') return NEW_WEBHOOK;
  const { kind, name, events, enabled } = target.webhook;
  return { kind, name, url: '', events, enabled };
}

export function withEvent(
  events: readonly NotificationEvent[],
  event: NotificationEvent,
  checked: boolean,
): NotificationEvent[] {
  return EVENTS.filter((known) =>
    known === event ? checked : events.includes(known),
  );
}

function sameEvents(
  left: readonly NotificationEvent[],
  right: readonly NotificationEvent[],
): boolean {
  return EVENTS.every(
    (event) => left.includes(event) === right.includes(event),
  );
}

export function newWebhookInput(values: WebhookFormValues): WebhookInput {
  return {
    kind: values.kind,
    name: values.name.trim(),
    url: values.url.trim(),
    events: [...values.events],
    enabled: values.enabled,
  };
}

export function changesUrl(
  target: WebhookFormTarget,
  values: WebhookFormValues,
  urlEnabled: boolean,
): boolean {
  return (
    target.mode === 'edit' &&
    webhookEdits(target.webhook, values, urlEnabled).url !== undefined
  );
}

export function webhookEdits(
  webhook: Webhook,
  values: WebhookFormValues,
  urlEnabled: boolean,
): WebhookEdits {
  const edits: WebhookEdits = {};
  const name = values.name.trim();
  const url = values.url.trim();
  if (name !== webhook.name) edits.name = name;
  if (urlEnabled && url !== '') edits.url = url;
  if (!sameEvents(values.events, webhook.events)) {
    edits.events = [...values.events];
  }
  if (values.enabled !== webhook.enabled) edits.enabled = values.enabled;
  return edits;
}

export function formChanged(
  target: WebhookFormTarget | undefined,
  values: WebhookFormValues,
  urlEnabled: boolean,
): boolean {
  if (target === undefined) return false;
  if (target.mode === 'edit') {
    return (
      Object.keys(webhookEdits(target.webhook, values, urlEnabled)).length > 0
    );
  }
  const input = newWebhookInput(values);
  return (
    input.kind !== NEW_WEBHOOK.kind ||
    input.name !== '' ||
    input.url !== '' ||
    !sameEvents(input.events, NEW_WEBHOOK.events) ||
    input.enabled !== NEW_WEBHOOK.enabled
  );
}

export function formComplete(
  target: WebhookFormTarget | undefined,
  values: WebhookFormValues,
  urlEnabled: boolean,
): boolean {
  if (target === undefined || values.name.trim() === '') return false;
  if (values.events.length === 0) return false;
  if (target.mode === 'add') return values.url.trim() !== '';
  return formChanged(target, values, urlEnabled);
}
