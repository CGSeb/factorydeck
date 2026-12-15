import { type Maybe, allDefined } from './maybe.ts';
import type { Field } from '../notifications/fields.ts';
import {
  type NotificationEvent,
  type Webhook,
  type WebhookKind,
  type WebhookList,
  isEvent,
  isKind,
} from '../notifications/types.ts';
import {
  DATABASE_UNREACHABLE,
  OFFLINE,
  SERVER_UNREACHABLE,
  defaultFetch,
  errorOf,
  failed,
  failureOf,
  isRecord,
  send,
  unreachableOf,
} from './api-client.ts';
import { PROJECTS_URL } from './projects-api.ts';

export type { Webhook, WebhookList };

export type WebhooksLoad =
  WebhookList | { status: 'missing' } | { status: 'failed'; message: string };

export type LoadWebhooks = (projectId: number) => Promise<WebhooksLoad>;

export type TestOutcome =
  | { status: 'sent' }
  | { status: 'refused'; error: string }
  | { status: 'missing' }
  | { status: 'failed'; message: string };

export type TestWebhook = (
  projectId: number,
  webhookId: number,
) => Promise<TestOutcome>;

export type RemoveWebhookOutcome =
  { status: 'removed' } | { status: 'failed'; message: string };

export type RemoveWebhook = (
  projectId: number,
  webhookId: number,
) => Promise<RemoveWebhookOutcome>;

export type WebhookField = Field;

export interface WebhookInput {
  kind: WebhookKind;
  name: string;
  url: string;
  events: NotificationEvent[];
  enabled: boolean;
}

export type WebhookEdits = Partial<Omit<WebhookInput, 'kind'>>;

export type SaveWebhookOutcome =
  | { status: 'saved'; webhook: Webhook }
  | { status: 'invalid'; field: WebhookField; message: string }
  | { status: 'missing' }
  | { status: 'failed'; message: string };

export type AddWebhook = (
  projectId: number,
  input: WebhookInput,
) => Promise<SaveWebhookOutcome>;

export type EditWebhook = (
  projectId: number,
  webhookId: number,
  edits: WebhookEdits,
) => Promise<SaveWebhookOutcome>;

export interface WebhookSources {
  loadWebhooks: LoadWebhooks;
  testWebhook: TestWebhook;
  removeWebhook: RemoveWebhook;
  addWebhook: AddWebhook;
  editWebhook: EditWebhook;
}

export type MaybeWebhookSources = Maybe<WebhookSources>;

export function webhookSourcesOf(
  sources: MaybeWebhookSources,
): WebhookSources | undefined {
  if (
    !allDefined<WebhookSources>(sources, {
      loadWebhooks: true,
      testWebhook: true,
      removeWebhook: true,
      addWebhook: true,
      editWebhook: true,
    })
  ) {
    return undefined;
  }
  const { loadWebhooks, testWebhook, removeWebhook } = sources;
  const { addWebhook, editWebhook } = sources;
  return { loadWebhooks, testWebhook, removeWebhook, addWebhook, editWebhook };
}

export const LOAD_FAILED = 'Could not load the webhooks';

export function webhooksUrl(projectId: number): string {
  return `${PROJECTS_URL}/${String(projectId)}/webhooks`;
}

function webhookUrl(projectId: number, webhookId: number): string {
  return `${webhooksUrl(projectId)}/${String(webhookId)}`;
}

function isTime(value: unknown): value is string | null {
  return value === null || typeof value === 'string';
}

function isWebhook(value: unknown): value is Webhook {
  if (!isRecord(value)) return false;
  const events = value['events'];
  return (
    typeof value['id'] === 'number' &&
    isKind(value['kind']) &&
    typeof value['name'] === 'string' &&
    typeof value['urlHint'] === 'string' &&
    Array.isArray(events) &&
    events.every(isEvent) &&
    typeof value['enabled'] === 'boolean' &&
    isTime(value['lastSuccessAt']) &&
    isTime(value['lastFailureAt']) &&
    isTime(value['lastFailure'])
  );
}

function isWebhookList(value: unknown): value is WebhookList {
  if (!isRecord(value)) return false;
  const webhooks = value['webhooks'];
  return (
    value['status'] === 'ok' &&
    typeof value['refreshSeconds'] === 'number' &&
    typeof value['secretKey'] === 'boolean' &&
    typeof value['links'] === 'boolean' &&
    Array.isArray(webhooks) &&
    webhooks.every(isWebhook)
  );
}

function loadFailure(status: number, body: unknown): WebhooksLoad {
  if (status === 404) return { status: 'missing' };
  if (status === 503) return failed(DATABASE_UNREACHABLE);
  const error = errorOf(body);
  return failed(
    error === undefined ? SERVER_UNREACHABLE : `${LOAD_FAILED}: ${error}`,
  );
}

export function webhooksLoader(
  fetchImpl: typeof fetch = defaultFetch,
): LoadWebhooks {
  return async (projectId) => {
    const reply = await send(fetchImpl, webhooksUrl(projectId));
    if (reply === OFFLINE) return failed();
    if (reply.status === 200 && isWebhookList(reply.body)) return reply.body;
    return loadFailure(reply.status, reply.body);
  };
}

function testAnswer(body: unknown): TestOutcome {
  if (isRecord(body) && body['ok'] === true) return { status: 'sent' };
  const error = isRecord(body) ? body['error'] : undefined;
  if (isRecord(body) && body['ok'] === false && typeof error === 'string') {
    return { status: 'refused', error };
  }
  return failed();
}

export function webhookTester(
  fetchImpl: typeof fetch = defaultFetch,
): TestWebhook {
  return async (projectId, webhookId) => {
    const reply = await send(
      fetchImpl,
      `${webhookUrl(projectId, webhookId)}/test`,
      { method: 'POST' },
    );
    if (reply === OFFLINE) return failed();
    if (reply.status === 200) return testAnswer(reply.body);
    if (reply.status === 404) return { status: 'missing' };
    return failed(errorOf(reply.body) ?? unreachableOf(reply.status));
  };
}

export function webhookRemover(
  fetchImpl: typeof fetch = defaultFetch,
): RemoveWebhook {
  return async (projectId, webhookId) => {
    const reply = await send(fetchImpl, webhookUrl(projectId, webhookId), {
      method: 'DELETE',
    });
    if (reply === OFFLINE) return failed();
    if (reply.status === 204 || reply.status === 404) {
      return { status: 'removed' };
    }
    return failureOf(reply);
  };
}

const FIELDS: readonly WebhookField[] = [
  'kind',
  'name',
  'url',
  'events',
  'enabled',
];

function fieldOf(body: unknown): WebhookField | undefined {
  const field = isRecord(body) ? body['field'] : undefined;
  return FIELDS.find((known) => known === field);
}

function saveFailure(status: number, body: unknown): SaveWebhookOutcome {
  if (status === 404) return { status: 'missing' };
  const error = errorOf(body);
  const field = fieldOf(body);
  if (status === 400 && field !== undefined && error !== undefined) {
    return { status: 'invalid', field, message: error };
  }
  return failed(error ?? unreachableOf(status));
}

async function sendSave(
  fetchImpl: typeof fetch,
  url: string,
  [method, body]: ['POST' | 'PATCH', object],
): Promise<SaveWebhookOutcome> {
  const reply = await send(fetchImpl, url, { method, json: body });
  if (reply === OFFLINE) return failed();
  if (reply.status >= 200 && reply.status < 300) {
    return isWebhook(reply.body)
      ? { status: 'saved', webhook: reply.body }
      : failed();
  }
  return saveFailure(reply.status, reply.body);
}

export function webhookAdder(
  fetchImpl: typeof fetch = defaultFetch,
): AddWebhook {
  return (projectId, input) =>
    sendSave(fetchImpl, webhooksUrl(projectId), ['POST', input]);
}

export function webhookEditor(
  fetchImpl: typeof fetch = defaultFetch,
): EditWebhook {
  return (projectId, webhookId, edits) =>
    sendSave(fetchImpl, webhookUrl(projectId, webhookId), ['PATCH', edits]);
}

export function webhookSources(
  fetchImpl: typeof fetch = defaultFetch,
): WebhookSources {
  return {
    loadWebhooks: webhooksLoader(fetchImpl),
    testWebhook: webhookTester(fetchImpl),
    removeWebhook: webhookRemover(fetchImpl),
    addWebhook: webhookAdder(fetchImpl),
    editWebhook: webhookEditor(fetchImpl),
  };
}
