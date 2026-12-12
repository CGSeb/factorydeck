import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { notificationDelivery } from '../db/schema.ts';
import { queueNotification } from '../notifications/queue.ts';
import { type AuthHarness, START, authHarness } from '../test/auth-app.ts';
import { call, shop, signIn } from '../test/webhook-routes.ts';
import {
  KEY_TEXT,
  addWebhook,
  deliveriesOf,
  message,
  webhookRow,
} from '../test/webhooks.ts';

let h: AuthHarness;
let cookie: string;
let id: number;
let hook: number;

beforeEach(async () => {
  h = await authHarness({ linkRoots: false });
  h.secretKey = KEY_TEXT;
  cookie = await signIn(h);
  id = await shop(h);
  hook = await addWebhook(h.db, id, { events: ['merged', 'waiting'] });
  for (const [event, key] of [
    ['merged', '1'],
    ['waiting', '2'],
    ['merged', '3'],
  ] as const) {
    await queueNotification(
      h.db,
      { projectId: id, event, key, message: message(), at: START },
      START,
    );
  }
  await h.db.insert(notificationDelivery).values({
    webhookId: hook,
    event: 'merged',
    eventKey: 'sent',
    message: message(),
    createdAt: START,
    attempts: 1,
    sentAt: START,
  });
});

afterEach(async () => {
  await h.close();
});

async function keys(): Promise<string[]> {
  return (await deliveriesOf(h.db, hook)).map((row) => row.eventKey);
}

describe('cancelling deliveries not sent yet', () => {
  it('deletes the pending deliveries of an event the webhook loses', async () => {
    const response = await call(
      h,
      ['PATCH', `${id}/webhooks/${hook}`],
      cookie,
      {
        body: { events: ['waiting'] },
      },
    );
    expect(response.status).toBe(200);
    expect(await keys()).toEqual(['2', 'sent']);
  });

  it('deletes every pending delivery when the webhook is turned off', async () => {
    const response = await call(
      h,
      ['PATCH', `${id}/webhooks/${hook}`],
      cookie,
      {
        body: { enabled: false, events: ['merged', 'waiting'] },
      },
    );
    expect(response.status).toBe(200);
    expect(await keys()).toEqual(['sent']);
  });

  it('keeps them for a change of name, URL or a turn on', async () => {
    const response = await call(
      h,
      ['PATCH', `${id}/webhooks/${hook}`],
      cookie,
      {
        body: {
          name: 'Renamed',
          enabled: true,
          events: ['waiting', 'merged'],
          url: 'https://example.test/new',
        },
      },
    );
    expect(response.status).toBe(200);
    expect(await keys()).toEqual(['1', '2', '3', 'sent']);
  });
});

describe('a project and its webhooks', () => {
  it('removing a project removes its webhooks and their deliveries', async () => {
    const response = await call(h, ['DELETE', String(id)], cookie);
    expect(response.status).toBe(204);
    expect(await webhookRow(h.db, hook)).toBeUndefined();
    expect(await deliveriesOf(h.db)).toEqual([]);
  });

  it('changing the remote of a project keeps them', async () => {
    const response = await call(h, ['PATCH', String(id)], cookie, {
      body: { remote: 'https://github.com/owner/renamed' },
    });
    expect(response.status).toBe(200);
    expect(await webhookRow(h.db, hook)).toMatchObject({ projectId: id });
    expect(await keys()).toEqual(['1', '2', '3', 'sent']);
  });
});
