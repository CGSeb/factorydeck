import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { notificationDelivery } from '../db/schema.ts';
import { decryptSecret } from '../team/token-cipher.ts';
import { type AuthHarness, START, authHarness } from '../test/auth-app.ts';
import {
  NEW_SLACK,
  SLACK_URL,
  call,
  shop,
  signIn,
} from '../test/webhook-routes.ts';
import {
  KEY,
  KEY_TEXT,
  addWebhook,
  deliveriesOf,
  webhookRow,
} from '../test/webhooks.ts';

let h: AuthHarness;

beforeEach(async () => {
  h = await authHarness({ linkRoots: false });
  h.secretKey = KEY_TEXT;
});

afterEach(async () => {
  await h.close();
});

const ADDED = {
  kind: 'slack',
  name: 'Team channel',
  urlHint: 'hooks.slack.com/…x9Kq',
  events: ['merged', 'waiting'],
  enabled: true,
  createdAt: START.toISOString(),
  lastSuccessAt: null,
  lastFailureAt: null,
  lastFailure: null,
};

describe('webhook routes', () => {
  it('adds a webhook, stores its URL encrypted, and never sends the URL back', async () => {
    const cookie = await signIn(h);
    const id = await shop(h);
    const response = await call(h, ['POST', `${id}/webhooks`], cookie, {
      body: { ...NEW_SLACK, extra: 1 },
    });

    expect(response.status).toBe(201);
    const text = await response.text();
    expect(text).not.toContain('secretTOKEN');
    const body = JSON.parse(text) as { id: number };
    expect(body).toEqual({ id: body.id, ...ADDED });
    const row = await webhookRow(h.db, body.id);
    expect(row?.urlCiphertext).not.toContain('secretTOKEN');
    expect(
      decryptSecret(
        KEY,
        { kind: 'notification-webhook', projectId: id },
        row?.urlCiphertext ?? '',
      ),
    ).toBe(SLACK_URL);
    expect(
      decryptSecret(
        KEY,
        { kind: 'notification-webhook', projectId: id + 1 },
        row?.urlCiphertext ?? '',
      ),
    ).toBe(undefined);
  });

  it('lists the webhooks in creation order with the key and links flags', async () => {
    const cookie = await signIn(h);
    const id = await shop(h);
    const later = await addWebhook(h.db, id, {
      name: 'Later',
      createdAt: new Date(START.getTime() + 1000),
    });
    const first = await addWebhook(h.db, id, {
      name: 'First',
      kind: 'discord',
    });
    const second = await addWebhook(h.db, id, { name: 'Second' });
    h.publicUrl = 'https://deck.example.test';

    const response = await call(h, ['GET', `${id}/webhooks`], cookie);
    expect(response.status).toBe(200);
    const text = await response.text();
    expect(text).not.toContain('https://hooks.example.test');
    expect(JSON.parse(text)).toMatchObject({
      status: 'ok',
      refreshSeconds: 10,
      secretKey: true,
      links: true,
      webhooks: [
        { id: first, name: 'First', kind: 'discord' },
        { id: second, name: 'Second' },
        { id: later, name: 'Later' },
      ],
    });
  });

  it('answers secretKey and links false without them, and an empty list', async () => {
    const cookie = await signIn(h);
    const id = await shop(h);
    h.secretKey = undefined;
    const response = await call(h, ['GET', `${id}/webhooks`], cookie);
    expect(await response.json()).toEqual({
      status: 'ok',
      refreshSeconds: 10,
      secretKey: false,
      links: false,
      webhooks: [],
    });
  });

  it('answers 404 for a bad id or no project, and 503 while the database is down', async () => {
    const cookie = await signIn(h);
    const id = await shop(h);
    for (const path of ['0', '01', 'x', String(id + 1)]) {
      const response = await call(h, ['GET', `${path}/webhooks`], cookie);
      expect(response.status).toBe(404);
      expect(await response.json()).toEqual({ error: 'Not found' });
    }
    const down = await call(h, ['GET', `${id}/webhooks`], cookie, {
      up: false,
    });
    expect(down.status).toBe(503);
    expect(await down.json()).toEqual({
      status: 'unreachable',
      refreshSeconds: 10,
    });
  });

  it('removes a webhook and its deliveries', async () => {
    const cookie = await signIn(h);
    const id = await shop(h);
    const hook = await addWebhook(h.db, id);
    await h.db.insert(notificationDelivery).values({
      webhookId: hook,
      event: 'merged',
      eventKey: '12',
      message: { title: 't', lines: [], links: [], data: {} },
      createdAt: START,
      nextAttemptAt: START,
    });

    const response = await call(
      h,
      ['DELETE', `${id}/webhooks/${hook}`],
      cookie,
    );
    expect(response.status).toBe(204);
    expect(await webhookRow(h.db, hook)).toBeUndefined();
    expect(await deliveriesOf(h.db)).toEqual([]);
    const again = await call(h, ['DELETE', `${id}/webhooks/${hook}`], cookie);
    expect(again.status).toBe(404);
  });

  it('answers 404 to DELETE for a bad id, another project, or 503 while the database is down', async () => {
    const cookie = await signIn(h);
    const id = await shop(h);
    const hook = await addWebhook(h.db, id);
    for (const path of [
      `${id}/webhooks/0`,
      `x/webhooks/${hook}`,
      `${id + 1}/webhooks/${hook}`,
    ]) {
      expect((await call(h, ['DELETE', path], cookie)).status).toBe(404);
    }
    const down = await call(h, ['DELETE', `${id}/webhooks/${hook}`], cookie, {
      up: false,
    });
    expect(down.status).toBe(503);
    expect(await webhookRow(h.db, hook)).toBeDefined();
  });

  it('refuses a dev with 403 and no session with 401', async () => {
    const cookie = await signIn(h, 'dev');
    const id = await shop(h);
    const dev = await call(h, ['GET', `${id}/webhooks`], cookie);
    expect(dev.status).toBe(403);
    expect(await dev.json()).toEqual({ error: 'Managers only' });
    const anonymous = await call(h, ['POST', `${id}/webhooks`], '', {
      body: NEW_SLACK,
    });
    expect(anonymous.status).toBe(401);
  });
});
