import type { Field } from '../notifications/fields.ts';
import {
  type NotificationEvent,
  type Webhook,
  type WebhookKind,
  type WebhookList,
  isEvent,
  isKind,
} from '../notifications/types.ts';
import { DATABASE_UNREACHABLE, SERVER_UNREACHABLE } from './auth-api.ts';
import { PROJECTS_URL, errorOf } from './projects-api.ts';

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

export type MaybeWebhookSources = {
  [K in keyof WebhookSources]?: WebhookSources[K] | undefined;
};

export function webhookSourcesOf(
  sources: MaybeWebhookSources,
): WebhookSources | undefined {
  const { loadWebhooks, testWebhook, removeWebhook } = sources;
  const { addWebhook, editWebhook } = sources;
  if (
    loadWebhooks === undefined ||
    testWebhook === undefined ||
    removeWebhook === undefined ||
    addWebhook === undefined ||
    editWebhook === undefined
  ) {
    return undefined;
  }
  return { loadWebhooks, testWebhook, removeWebhook, addWebhook, editWebhook };
}

export const LOAD_FAILED = 'Could not load the webhooks';

export function webhooksUrl(projectId: number): string {
  return `${PROJECTS_URL}/${String(projectId)}/webhooks`;
}

function webhookUrl(projectId: number, webhookId: number): string {
  return `${webhooksUrl(projectId)}/${String(webhookId)}`;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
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
  if (status === 503)
    return { status: 'failed', message: DATABASE_UNREACHABLE };
  const error = errorOf(body);
  return {
    status: 'failed',
    message:
      error === undefined ? SERVER_UNREACHABLE : `${LOAD_FAILED}: ${error}`,
  };
}

export function webhooksLoader(
  fetchImpl: typeof fetch = (...args) => fetch(...args),
): LoadWebhooks {
  return async (projectId) => {
    let response: Response;
    try {
      response = await fetchImpl(webhooksUrl(projectId));
    } catch {
      return { status: 'failed', message: SERVER_UNREACHABLE };
    }
    const body: unknown = await response.json().catch(() => undefined);
    if (response.status === 200 && isWebhookList(body)) return body;
    return loadFailure(response.status, body);
  };
}

function testAnswer(body: unknown): TestOutcome {
  if (isRecord(body) && body['ok'] === true) return { status: 'sent' };
  const error = isRecord(body) ? body['error'] : undefined;
  if (isRecord(body) && body['ok'] === false && typeof error === 'string') {
    return { status: 'refused', error };
  }
  return { status: 'failed', message: SERVER_UNREACHABLE };
}

export function webhookTester(
  fetchImpl: typeof fetch = (...args) => fetch(...args),
): TestWebhook {
  return async (projectId, webhookId) => {
    let response: Response;
    try {
      response = await fetchImpl(`${webhookUrl(projectId, webhookId)}/test`, {
        method: 'POST',
      });
    } catch {
      return { status: 'failed', message: SERVER_UNREACHABLE };
    }
    const body: unknown = await response.json().catch(() => undefined);
    if (response.status === 200) return testAnswer(body);
    if (response.status === 404) return { status: 'missing' };
    const error = errorOf(body);
    if (error !== undefined) return { status: 'failed', message: error };
    return {
      status: 'failed',
      message:
        response.status === 503 ? DATABASE_UNREACHABLE : SERVER_UNREACHABLE,
    };
  };
}

export function webhookRemover(
  fetchImpl: typeof fetch = (...args) => fetch(...args),
): RemoveWebhook {
  return async (projectId, webhookId) => {
    let response: Response;
    try {
      response = await fetchImpl(webhookUrl(projectId, webhookId), {
        method: 'DELETE',
      });
    } catch {
      return { status: 'failed', message: SERVER_UNREACHABLE };
    }
    if (response.status === 204 || response.status === 404) {
      return { status: 'removed' };
    }
    if (response.status === 503) {
      return { status: 'failed', message: DATABASE_UNREACHABLE };
    }
    const body: unknown = await response.json().catch(() => undefined);
    return { status: 'failed', message: errorOf(body) ?? SERVER_UNREACHABLE };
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
  if (error !== undefined) return { status: 'failed', message: error };
  return {
    status: 'failed',
    message: status === 503 ? DATABASE_UNREACHABLE : SERVER_UNREACHABLE,
  };
}

async function sendSave(
  fetchImpl: typeof fetch,
  url: string,
  [method, body]: ['POST' | 'PATCH', object],
): Promise<SaveWebhookOutcome> {
  let response: Response;
  try {
    response = await fetchImpl(url, {
      method,
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
    });
  } catch {
    return { status: 'failed', message: SERVER_UNREACHABLE };
  }
  const answer: unknown = await response.json().catch(() => undefined);
  if (response.ok) {
    return isWebhook(answer)
      ? { status: 'saved', webhook: answer }
      : { status: 'failed', message: SERVER_UNREACHABLE };
  }
  return saveFailure(response.status, answer);
}

export function webhookAdder(
  fetchImpl: typeof fetch = (...args) => fetch(...args),
): AddWebhook {
  return (projectId, input) =>
    sendSave(fetchImpl, webhooksUrl(projectId), ['POST', input]);
}

export function webhookEditor(
  fetchImpl: typeof fetch = (...args) => fetch(...args),
): EditWebhook {
  return (projectId, webhookId, edits) =>
    sendSave(fetchImpl, webhookUrl(projectId, webhookId), ['PATCH', edits]);
}

export function webhookSources(
  fetchImpl: typeof fetch = (...args) => fetch(...args),
): WebhookSources {
  return {
    loadWebhooks: webhooksLoader(fetchImpl),
    testWebhook: webhookTester(fetchImpl),
    removeWebhook: webhookRemover(fetchImpl),
    addWebhook: webhookAdder(fetchImpl),
    editWebhook: webhookEditor(fetchImpl),
  };
}
