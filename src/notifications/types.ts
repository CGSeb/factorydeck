export const EVENTS = [
  'job-failed',
  'merged',
  'merge-refused',
  'waiting',
] as const;

export type NotificationEvent = (typeof EVENTS)[number];

export const TEST_EVENT = 'test';

export type DeliveryEvent = NotificationEvent | typeof TEST_EVENT;

export const KINDS = ['slack', 'discord', 'generic'] as const;

export type WebhookKind = (typeof KINDS)[number];

export type MessageLink =
  { label: string; url: string } | { label: string; path: string };

export interface Message {
  title: string;
  lines: string[];
  links: MessageLink[];
  data: Record<string, unknown>;
}

export interface Webhook {
  id: number;
  kind: WebhookKind;
  name: string;
  urlHint: string;
  events: NotificationEvent[];
  enabled: boolean;
  createdAt: string;
  lastSuccessAt: string | null;
  lastFailureAt: string | null;
  lastFailure: string | null;
}

export interface WebhookList {
  status: 'ok';
  refreshSeconds: number;
  secretKey: boolean;
  links: boolean;
  webhooks: Webhook[];
}

export const NO_SECRET_KEY = 'No secret key: set FACTORYDECK_SECRET_KEY';
export const UNDECRYPTABLE = 'Could not decrypt the URL: set it again';
export const TOO_MANY_WEBHOOKS = 'A project has at most 10 webhooks';
export const MAX_WEBHOOKS = 10;

export function isEvent(value: unknown): value is NotificationEvent {
  return EVENTS.some((event) => event === value);
}

export function isKind(value: unknown): value is WebhookKind {
  return KINDS.some((kind) => kind === value);
}

export function storedKind(value: string): WebhookKind {
  if (!isKind(value)) throw new Error(`Unknown webhook kind ${value}`);
  return value;
}

export function storedEvent(value: string): DeliveryEvent {
  if (value === TEST_EVENT || isEvent(value)) return value;
  throw new Error(`Unknown notification event ${value}`);
}

export function storedEvents(values: readonly string[]): NotificationEvent[] {
  return EVENTS.filter((event) => values.includes(event));
}
