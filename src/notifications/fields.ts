import { webhookUrl } from './urls.ts';
import {
  EVENTS,
  type NotificationEvent,
  type WebhookKind,
  isEvent,
  isKind,
} from './types.ts';

export const KIND_ERROR = 'Choose Slack, Discord or Generic webhook';
export const NAME_ERROR = 'Name must be text of 1 to 60 characters';
export const EVENTS_ERROR = 'Choose at least one event';
export const ENABLED_ERROR = 'Must be true or false';
const MAX_NAME = 60;

export type Field = 'kind' | 'name' | 'url' | 'events' | 'enabled';

export type Checked<T> =
  { ok: true; value: T } | { ok: false; error: string; field: Field };

export interface WebhookUrl {
  url: string;
  hint: string;
}

export interface NewWebhook {
  kind: WebhookKind;
  name: string;
  url: WebhookUrl;
  events: NotificationEvent[];
  enabled: boolean;
}

export interface WebhookChanges {
  name?: string;
  url?: WebhookUrl;
  events?: NotificationEvent[];
  enabled?: boolean;
}

type Body = Record<string, unknown>;

function refused<T>(field: Field, error: string): Checked<T> {
  return { ok: false, error, field };
}

function hasControl(text: string): boolean {
  for (let index = 0; index < text.length; index += 1) {
    const code = text.charCodeAt(index);
    if (code <= 0x1f || code === 0x7f) return true;
  }
  return false;
}

function nameOf(value: unknown): Checked<string> {
  if (typeof value !== 'string') return refused('name', NAME_ERROR);
  const name = value.trim();
  if (name.length < 1 || name.length > MAX_NAME || hasControl(name)) {
    return refused('name', NAME_ERROR);
  }
  return { ok: true, value: name };
}

function urlOf(kind: WebhookKind, value: unknown): Checked<WebhookUrl> {
  const checked = webhookUrl(kind, value);
  return checked.ok
    ? { ok: true, value: { url: checked.url, hint: checked.hint } }
    : refused('url', checked.error);
}

function eventsOf(value: unknown): Checked<NotificationEvent[]> {
  if (!Array.isArray(value) || value.length === 0 || !value.every(isEvent)) {
    return refused('events', EVENTS_ERROR);
  }
  return { ok: true, value: EVENTS.filter((event) => value.includes(event)) };
}

function enabledOf(value: unknown): Checked<boolean> {
  return typeof value === 'boolean'
    ? { ok: true, value }
    : refused('enabled', ENABLED_ERROR);
}

export function newWebhookFields(body: Body): Checked<NewWebhook> {
  const kind = body['kind'];
  if (!isKind(kind)) return refused('kind', KIND_ERROR);
  const name = nameOf(body['name']);
  if (!name.ok) return name;
  const url = urlOf(kind, body['url']);
  if (!url.ok) return url;
  const events = eventsOf(body['events']);
  if (!events.ok) return events;
  const enabled = enabledOf(body['enabled']);
  if (!enabled.ok) return enabled;
  return {
    ok: true,
    value: {
      kind,
      name: name.value,
      url: url.value,
      events: events.value,
      enabled: enabled.value,
    },
  };
}

function checkedField<T>(
  body: Body,
  field: Field,
  check: (value: unknown) => Checked<T>,
): Checked<T | undefined> {
  return body[field] === undefined
    ? { ok: true, value: undefined }
    : check(body[field]);
}

export function sendsUrl(body: Body): boolean {
  return body['url'] !== undefined;
}

export function webhookChanges(
  body: Body,
  kind: WebhookKind | undefined,
): Checked<WebhookChanges> {
  const name = checkedField(body, 'name', nameOf);
  if (!name.ok) return name;
  const url: Checked<WebhookUrl | undefined> =
    kind === undefined
      ? { ok: true, value: undefined }
      : checkedField(body, 'url', (value) => urlOf(kind, value));
  if (!url.ok) return url;
  const events = checkedField(body, 'events', eventsOf);
  if (!events.ok) return events;
  const enabled = checkedField(body, 'enabled', enabledOf);
  if (!enabled.ok) return enabled;
  const changes: WebhookChanges = {};
  if (name.value !== undefined) changes.name = name.value;
  if (url.value !== undefined) changes.url = url.value;
  if (events.value !== undefined) changes.events = events.value;
  if (enabled.value !== undefined) changes.enabled = enabled.value;
  return { ok: true, value: changes };
}
