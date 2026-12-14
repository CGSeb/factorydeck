import { eq } from 'drizzle-orm';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { notificationWebhook } from '../db/schema.ts';
import { encryptSecret } from '../team/token-cipher.ts';
import {
  type DeliveryHarness,
  deliveryHarness,
} from '../test/delivery-harness.ts';
import { held, status } from '../test/fake-webhook.ts';
import { KEY, T0, deliveriesOf, later, webhookRow } from '../test/webhooks.ts';
import { STOPPED_DURING_SEND, claimNext } from './claim.ts';
import { MAX_PARALLEL_WEBHOOKS } from './deliver.ts';

const MINUTE = 60_000;

let h: DeliveryHarness;

beforeEach(async () => {
  h = await deliveryHarness();
});

afterEach(async () => {
  await h.close();
});

function titles(): unknown[] {
  return h.hook.received.map((received) =>
    received.json !== null && typeof received.json === 'object'
      ? (received.json as { title?: unknown }).title
      : undefined,
  );
}

describe('delivery order and concurrency', () => {
  it('sends the deliveries of one webhook one at a time, in queue order', async () => {
    const hook = await h.webhook({ events: ['merged', 'waiting'] });
    await h.queue('1');
    await h.queue('2', 'waiting');
    const gate = held();
    h.hook.replies.push(gate.reply);
    const deliverer = h.deliverer();
    const delivered = deliverer.deliverDue();
    await h.hook.next();
    const second = h.hook.next();
    for (let tick = 0; tick < 3; tick += 1) {
      expect(await deliverer.startDue()).toEqual([]);
    }
    expect(titles()).toEqual(['Item 1']);
    expect((await deliveriesOf(h.db, hook)).map((row) => row.attempts)).toEqual(
      [1, 0],
    );
    gate.release(status(200));
    await second;
    await delivered;

    expect(titles()).toEqual(['Item 1', 'Item 2']);
  });

  it('never sends one delivery twice from two senders on one database', async () => {
    const hooks = await Promise.all([h.webhook(), h.webhook(), h.webhook()]);
    for (const key of ['a', 'b', 'c']) await h.queue(key);
    await Promise.all([h.deliverer().deliverDue(), h.deliverer().deliverDue()]);

    expect(h.hook.received).toHaveLength(9);
    for (const hook of hooks) {
      expect(
        (await deliveriesOf(h.db, hook)).map((row) => [
          row.attempts,
          row.sentAt,
        ]),
      ).toEqual([
        [1, T0],
        [1, T0],
        [1, T0],
      ]);
    }
  });

  it('starts at most 10 webhooks at once', async () => {
    for (let index = 0; index <= MAX_PARALLEL_WEBHOOKS; index += 1) {
      await h.webhook();
    }
    await h.queue();
    const deliverer = h.deliverer();
    const started = await deliverer.startDue();
    expect(started).toHaveLength(MAX_PARALLEL_WEBHOOKS);
    await Promise.all(started);
    await deliverer.deliverDue();
    expect(h.hook.received).toHaveLength(MAX_PARALLEL_WEBHOOKS + 1);
  });

  it('tries again at the pushed time a delivery whose sender died after its claim', async () => {
    const hook = await h.webhook();
    await h.queue();
    const claim = await claimNext(h.db, hook, T0);
    expect(claim).toMatchObject({ attempts: 1 });

    await h.deliverer().deliverDue();
    expect(h.hook.received).toEqual([]);

    h.clock = later(MINUTE);
    await h.deliverer().deliverDue();
    expect(h.hook.received).toHaveLength(1);
    expect(await deliveriesOf(h.db, hook)).toMatchObject([
      { attempts: 2, sentAt: later(MINUTE) },
    ]);
  });

  it('fails a delivery whose last try died, 10 minutes after its claim', async () => {
    const hook = await h.webhook();
    await h.queue();
    h.hook.replies.push(status(500, 'boom'), status(500, 'boom'));
    await h.deliverer().deliverDue();
    h.clock = later(MINUTE);
    await h.deliverer().deliverDue();
    h.clock = later(6 * MINUTE);
    expect(await claimNext(h.db, hook, h.clock)).toMatchObject({ attempts: 3 });

    h.clock = later(16 * MINUTE - 1);
    await h.deliverer().deliverDue();
    expect(await deliveriesOf(h.db, hook)).toMatchObject([{ failedAt: null }]);

    h.clock = later(16 * MINUTE);
    await h.deliverer().deliverDue();
    expect(h.hook.received).toHaveLength(2);
    expect(await deliveriesOf(h.db, hook)).toMatchObject([
      { attempts: 3, failedAt: later(16 * MINUTE), error: 'HTTP 500: boom' },
    ]);
    expect(STOPPED_DURING_SEND).toMatch(/^Could not connect: /);
  });

  it('sends due deliveries after a restart, nothing being kept in memory', async () => {
    const hook = await h.webhook();
    await h.queue();
    h.hook.replies.push(status(503));
    await h.deliverer().deliverDue();

    h.clock = later(MINUTE);
    const restarted = h.deliverer();
    await restarted.deliverDue();
    expect(await deliveriesOf(h.db, hook)).toMatchObject([
      { attempts: 2, sentAt: later(MINUTE) },
    ]);
  });

  it('records a result on the webhook only when its URL did not change since the claim', async () => {
    const hook = await h.webhook();
    await h.queue();
    const gate = held();
    h.hook.replies.push(gate.reply);
    const delivered = h.deliverer().deliverDue();
    await h.hook.next();
    await h.db
      .update(notificationWebhook)
      .set({
        urlCiphertext: encryptSecret(
          KEY,
          { kind: 'notification-webhook', projectId: h.projectId },
          h.hook.url('/new'),
        ),
      })
      .where(eq(notificationWebhook.id, hook));
    gate.release(status(404));
    await delivered;

    expect(await deliveriesOf(h.db, hook)).toMatchObject([
      { failedAt: T0, error: 'HTTP 404' },
    ]);
    expect(await webhookRow(h.db, hook)).toMatchObject({
      lastFailureAt: null,
      lastFailure: null,
    });
  });

  it('sends with the URL as it is at send time', async () => {
    const hook = await h.webhook();
    await h.queue();
    await h.db
      .update(notificationWebhook)
      .set({
        urlCiphertext: encryptSecret(
          KEY,
          { kind: 'notification-webhook', projectId: h.projectId },
          h.hook.url('/new'),
        ),
      })
      .where(eq(notificationWebhook.id, hook));
    await h.deliverer().deliverDue();

    expect(h.hook.received.map((received) => received.path)).toEqual(['/new']);
  });
});
