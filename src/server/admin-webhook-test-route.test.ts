import { eq } from 'drizzle-orm';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { notificationWebhook } from '../db/schema.ts';
import { encryptSecret } from '../team/token-cipher.ts';
import { type AuthHarness, START, authHarness } from '../test/auth-app.ts';
import {
  type FakeWebhook,
  controlledSender,
  fakeWebhook,
  held,
  status,
} from '../test/fake-webhook.ts';
import { call, shop, signIn } from '../test/webhook-routes.ts';
import {
  KEY,
  KEY_TEXT,
  addWebhook,
  deliveriesOf,
  webhookRow,
} from '../test/webhooks.ts';

let h: AuthHarness;
let hook: FakeWebhook;
let cookie: string;
let id: number;
let webhook: number;

beforeEach(async () => {
  h = await authHarness({ linkRoots: false });
  hook = await fakeWebhook();
  h.secretKey = KEY_TEXT;
  h.webhookSender = controlledSender();
  cookie = await signIn(h);
  id = await shop(h);
  webhook = await addWebhook(h.db, id, { url: hook.url(), enabled: false });
});

afterEach(async () => {
  await hook.close();
  await h.close();
});

function test(path = `${id}/webhooks/${webhook}/test`, up = true) {
  return call(h, ['POST', path], cookie, { up });
}

describe('POST /api/admin/projects/:id/webhooks/:webhookId/test', () => {
  it('sends the test message once, even turned off, and records the success', async () => {
    h.publicUrl = 'https://deck.example.test';
    const response = await test();

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ ok: true });
    expect(hook.received.map((received) => received.json)).toEqual([
      {
        event: 'test',
        project: { id, name: 'Shop', slug: 'shop' },
        title: 'Test message',
        lines: ['FactoryDeck can post to this channel.'],
        links: [
          {
            label: 'Open the project settings',
            url: 'https://deck.example.test/projects/shop/notifications',
          },
        ],
        data: {},
        at: START.toISOString(),
      },
    ]);
    expect(hook.received[0]?.headers['user-agent']).toBe('FactoryDeck/9.9.9');
    expect(await deliveriesOf(h.db)).toEqual([]);
    expect(await webhookRow(h.db, webhook)).toMatchObject({
      lastSuccessAt: START,
      lastFailureAt: null,
    });
  });

  it('leaves the link out without a public URL', async () => {
    await test();
    expect(hook.received[0]?.json).toMatchObject({ links: [] });
  });

  it('answers the delivery error once, without retry, and records the failure', async () => {
    hook.replies.push(status(500, 'boom'));
    const response = await test();

    expect(await response.json()).toEqual({
      ok: false,
      error: 'HTTP 500: boom',
    });
    expect(hook.received).toHaveLength(1);
    expect(await webhookRow(h.db, webhook)).toMatchObject({
      lastFailureAt: START,
      lastFailure: 'HTTP 500: boom',
    });
  });

  it('answers a URL that cannot be decrypted', async () => {
    h.secretKey = Buffer.alloc(32, 9).toString('base64');
    const response = await test();
    expect(await response.json()).toEqual({
      ok: false,
      error: 'Could not decrypt the URL: set it again',
    });
    expect(hook.received).toEqual([]);
  });

  it('does not record the result when the URL changed during the send', async () => {
    const gate = held();
    hook.replies.push(gate.reply);
    const answered = test();
    await hook.next();
    await h.db
      .update(notificationWebhook)
      .set({
        urlCiphertext: encryptSecret(
          KEY,
          { kind: 'notification-webhook', projectId: id },
          hook.url('/new'),
        ),
      })
      .where(eq(notificationWebhook.id, webhook));
    gate.release(status(200));

    expect(await (await answered).json()).toEqual({ ok: true });
    expect(await webhookRow(h.db, webhook)).toMatchObject({
      lastSuccessAt: null,
    });
  });

  it('answers the key 503 before the database checks', async () => {
    h.secretKey = undefined;
    const response = await test(`${id + 1}/webhooks/${webhook}/test`, false);
    expect(response.status).toBe(503);
    expect(await response.json()).toEqual({
      error: 'No secret key: set FACTORYDECK_SECRET_KEY',
    });
  });

  it('answers 404 for a bad id, no project or no such webhook, and 503 while the database is down', async () => {
    for (const path of [
      `${id}/webhooks/01/test`,
      `${id + 1}/webhooks/${webhook}/test`,
      `${id}/webhooks/${webhook + 1}/test`,
    ]) {
      expect((await test(path)).status).toBe(404);
    }
    const down = await test(undefined, false);
    expect(down.status).toBe(503);
    expect(await down.json()).toEqual({
      status: 'unreachable',
      refreshSeconds: 10,
    });
    expect(hook.received).toEqual([]);
  });
});
