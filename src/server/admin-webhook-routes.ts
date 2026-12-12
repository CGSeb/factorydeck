import { type Context, Hono } from 'hono';
import {
  type WebhookChanges,
  newWebhookFields,
  sendsUrl,
  webhookChanges,
} from '../notifications/fields.ts';
import type { Sender } from '../notifications/send.ts';
import { sendTest, testResult } from '../notifications/test-message.ts';
import {
  NO_SECRET_KEY,
  TOO_MANY_WEBHOOKS,
  type WebhookList,
} from '../notifications/types.ts';
import type {
  Encrypted,
  WebhookStore,
} from '../notifications/webhook-store.ts';
import { type SecretKey, encryptWebhookUrl } from '../team/token-cipher.ts';
import { isRecord } from '../team/token-check.ts';
import type { ApiContext } from './api-context.ts';
import type { AuthEnv } from './auth-routes.ts';
import { pathId } from './path-id.ts';

export interface WebhookSource {
  secretKey: SecretKey;
  store: WebhookStore;
  sender: Sender;
  now?: () => Date;
}

const NOT_FOUND = { error: 'Not found' };
const KEY_MISSING = { error: NO_SECRET_KEY };

async function jsonObject(c: Context): Promise<Record<string, unknown>> {
  const body: unknown = await c.req.json().catch(() => undefined);
  return isRecord(body) ? body : {};
}

function ids(c: Context): { id: number; webhookId: number } | undefined {
  const id = pathId(c.req.param('id') ?? '');
  const webhookId = pathId(c.req.param('webhookId') ?? '');
  return id === undefined || webhookId === undefined
    ? undefined
    : { id, webhookId };
}

function keyOf(source: WebhookSource): Buffer | undefined {
  return source.secretKey.status === 'ok' ? source.secretKey.key : undefined;
}

function listRoutes(
  source: WebhookSource,
  context: ApiContext,
  routes: Hono<AuthEnv>,
): void {
  const { store } = source;
  routes.get('/:id/webhooks', async (c) => {
    const id = pathId(c.req.param('id'));
    if (id === undefined) return c.json(NOT_FOUND, 404);
    const webhooks = await context.fromDatabase(() => store.list(id));
    if (webhooks === undefined) return c.json(NOT_FOUND, 404);
    if ('status' in webhooks) return c.json(webhooks, 503);
    const body: WebhookList = {
      status: 'ok',
      refreshSeconds: context.refreshSeconds,
      secretKey: keyOf(source) !== undefined,
      links: context.publicUrl !== undefined,
      webhooks,
    };
    return c.json(body, 200);
  });
  routes.post('/:id/webhooks', async (c) => {
    const id = pathId(c.req.param('id'));
    if (id === undefined) return c.json(NOT_FOUND, 404);
    const fields = newWebhookFields(await jsonObject(c));
    if (!fields.ok) {
      return c.json({ error: fields.error, field: fields.field }, 400);
    }
    const key = keyOf(source);
    if (key === undefined) return c.json(KEY_MISSING, 503);
    const urlCiphertext = encryptWebhookUrl(key, id, fields.value.url.url);
    const by = c.get('account').id;
    const result = await context.fromDatabase(() =>
      store.add(id, { fields: fields.value, urlCiphertext }, by),
    );
    if (result.status === 'unreachable') return c.json(result, 503);
    if (result.status === 'missing') return c.json(NOT_FOUND, 404);
    if (result.status === 'full') {
      return c.json({ error: TOO_MANY_WEBHOOKS }, 409);
    }
    return c.json(result.webhook, 201);
  });
}

async function kindForUrl(
  store: WebhookStore,
  context: ApiContext,
  [body, id, webhookId]: [Record<string, unknown>, number, number],
) {
  if (!sendsUrl(body)) return undefined;
  return context.fromDatabase(() => store.kind(id, webhookId));
}

function encryptedChanges(
  key: Buffer | undefined,
  projectId: number,
  fields: WebhookChanges,
): Encrypted<WebhookChanges> {
  return {
    fields,
    urlCiphertext:
      fields.url === undefined || key === undefined
        ? undefined
        : encryptWebhookUrl(key, projectId, fields.url.url),
  };
}

function patchRoute(
  source: WebhookSource,
  context: ApiContext,
  routes: Hono<AuthEnv>,
): void {
  const { store } = source;
  routes.patch('/:id/webhooks/:webhookId', async (c) => {
    const path = ids(c);
    if (path === undefined) return c.json(NOT_FOUND, 404);
    const body = await jsonObject(c);
    const kind = await kindForUrl(store, context, [
      body,
      path.id,
      path.webhookId,
    ]);
    const fields = webhookChanges(
      body,
      typeof kind === 'string' ? kind : undefined,
    );
    if (!fields.ok) {
      return c.json({ error: fields.error, field: fields.field }, 400);
    }
    const key = keyOf(source);
    if (sendsUrl(body)) {
      if (key === undefined) return c.json(KEY_MISSING, 503);
      if (typeof kind === 'object') return c.json(kind, 503);
      if (kind === undefined) return c.json(NOT_FOUND, 404);
    }
    const changes = encryptedChanges(key, path.id, fields.value);
    const result = await context.fromDatabase(() =>
      store.update(path.id, path.webhookId, changes),
    );
    if (result === undefined) return c.json(NOT_FOUND, 404);
    if ('status' in result) return c.json(result, 503);
    return c.json(result, 200);
  });
}

function removeAndTestRoutes(
  source: WebhookSource,
  context: ApiContext,
  routes: Hono<AuthEnv>,
): void {
  const { store } = source;
  routes.delete('/:id/webhooks/:webhookId', async (c) => {
    const path = ids(c);
    if (path === undefined) return c.json(NOT_FOUND, 404);
    const removed = await context.fromDatabase(() =>
      store.remove(path.id, path.webhookId),
    );
    if (typeof removed === 'object') return c.json(removed, 503);
    return removed ? c.body(null, 204) : c.json(NOT_FOUND, 404);
  });
  routes.post('/:id/webhooks/:webhookId/test', async (c) => {
    const path = ids(c);
    if (path === undefined) return c.json(NOT_FOUND, 404);
    const key = keyOf(source);
    if (key === undefined) return c.json(KEY_MISSING, 503);
    const target = await context.fromDatabase(() =>
      store.target(path.id, path.webhookId),
    );
    if (target === undefined) return c.json(NOT_FOUND, 404);
    if ('status' in target) return c.json(target, 503);
    const now = source.now ?? (() => new Date());
    const answer = await sendTest(target, {
      key,
      sender: source.sender,
      publicUrl: context.publicUrl,
      now,
    });
    await context.fromDatabase(() =>
      store.record(target, testResult(answer, now())),
    );
    return c.json(answer, 200);
  });
}

export function webhookRoutes(
  source: WebhookSource,
  context: ApiContext,
): Hono<AuthEnv> {
  const routes = new Hono<AuthEnv>();
  listRoutes(source, context, routes);
  patchRoute(source, context, routes);
  removeAndTestRoutes(source, context, routes);
  return routes;
}
