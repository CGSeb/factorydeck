import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  type DeliveryHarness,
  deliveryHarness,
} from '../test/delivery-harness.ts';
import { held, status } from '../test/fake-webhook.ts';
import { T0, deliveriesOf, later, webhookRow } from '../test/webhooks.ts';
import { REDIRECTED, TIMED_OUT } from './send.ts';

const MINUTE = 60_000;

let h: DeliveryHarness;

beforeEach(async () => {
  h = await deliveryHarness();
});

afterEach(async () => {
  await h.close();
});

async function only(webhookId: number) {
  const [row] = await deliveriesOf(h.db, webhookId);
  return row;
}

describe('delivery', () => {
  it('sends a queued delivery in its format and records the success', async () => {
    const hook = await h.webhook();
    await h.queue();
    h.clock = later(5000);
    await h.deliverer().deliverDue();

    expect(h.hook.received.map((r) => r.json)).toEqual([
      {
        event: 'merged',
        project: { id: h.projectId, name: 'Shop', slug: 'shop' },
        title: 'Item 12',
        lines: ['Ready.'],
        links: [],
        data: { issue: '12' },
        at: T0.toISOString(),
      },
    ]);
    expect(await only(hook)).toMatchObject({
      attempts: 1,
      sentAt: later(5000),
      failedAt: null,
      error: null,
    });
    expect(await webhookRow(h.db, hook)).toMatchObject({
      lastSuccessAt: later(5000),
      lastFailureAt: null,
    });
  });

  it('retries a 500 one minute later, then succeeds', async () => {
    const hook = await h.webhook();
    await h.queue();
    h.hook.replies.push(status(500, 'boom'));
    await h.deliverer().deliverDue();
    expect(await only(hook)).toMatchObject({
      attempts: 1,
      error: 'HTTP 500: boom',
      nextAttemptAt: later(MINUTE),
      failedAt: null,
    });

    h.clock = later(MINUTE - 1);
    await h.deliverer().deliverDue();
    expect(h.hook.received).toHaveLength(1);

    h.clock = later(MINUTE);
    await h.deliverer().deliverDue();
    expect(h.hook.received).toHaveLength(2);
    expect(await only(hook)).toMatchObject({
      attempts: 2,
      sentAt: later(MINUTE),
    });
    expect(await webhookRow(h.db, hook)).toMatchObject({
      lastSuccessAt: later(MINUTE),
      lastFailureAt: null,
    });
  });

  it('fails after three tries, 1 and 5 minutes apart, and records the last failure', async () => {
    const hook = await h.webhook();
    await h.queue();
    h.hook.replies.push(status(500), status(502), status(503, 'down'));
    for (const at of [T0, later(MINUTE), later(6 * MINUTE)]) {
      h.clock = at;
      await h.deliverer().deliverDue();
    }
    h.clock = later(60 * MINUTE);
    await h.deliverer().deliverDue();

    expect(h.hook.received).toHaveLength(3);
    expect(await only(hook)).toMatchObject({
      attempts: 3,
      failedAt: later(6 * MINUTE),
      error: 'HTTP 503: down',
    });
    expect(await webhookRow(h.db, hook)).toMatchObject({
      lastFailureAt: later(6 * MINUTE),
      lastFailure: 'HTTP 503: down',
    });
  });

  it.each([
    ['a 404', status(404, 'no_service'), 'HTTP 404: no_service'],
    [
      'a redirect',
      status(301, '', { location: 'https://example.test' }),
      REDIRECTED,
    ],
  ])('fails at once on %s', async (_name, reply, error) => {
    const hook = await h.webhook();
    await h.queue();
    h.hook.replies.push(reply);
    await h.deliverer().deliverDue();

    expect(await only(hook)).toMatchObject({
      attempts: 1,
      failedAt: T0,
      error,
    });
    expect(await webhookRow(h.db, hook)).toMatchObject({
      lastFailureAt: T0,
      lastFailure: error,
    });
  });

  it('waits the Retry-After of a 429, and the schedule without one', async () => {
    const hook = await h.webhook();
    await h.queue();
    h.hook.replies.push(status(429, '', { 'retry-after': '30' }), status(429));
    await h.deliverer().deliverDue();
    expect(await only(hook)).toMatchObject({
      attempts: 1,
      nextAttemptAt: later(30_000),
    });

    h.clock = later(30_000);
    await h.deliverer().deliverDue();
    expect(await only(hook)).toMatchObject({
      attempts: 2,
      error: 'HTTP 429',
      nextAttemptAt: later(30_000 + 5 * MINUTE),
    });
  });

  it('retries a time-out', async () => {
    const hook = await h.webhook();
    await h.queue();
    const gate = held();
    h.hook.replies.push(gate.reply);
    const delivered = h.deliverer().deliverDue();
    await h.hook.next();
    h.sender.timeOut();
    await delivered;
    gate.release(status(200));

    expect(await only(hook)).toMatchObject({
      attempts: 1,
      error: TIMED_OUT,
      nextAttemptAt: later(MINUTE),
      failedAt: null,
    });
  });

  it('keeps deliveries queued without a secret key, and sends them once it is back', async () => {
    const hook = await h.webhook();
    await h.queue();
    h.key = undefined;
    await h.deliverer().deliverDue();
    h.key = 'not a key';
    await h.deliverer().deliverDue();
    expect(h.hook.received).toEqual([]);
    expect(await only(hook)).toMatchObject({ attempts: 0, error: null });

    h.key = Buffer.alloc(32, 7).toString('base64');
    h.clock = later(29 * 24 * 60 * MINUTE);
    await h.deliverer().deliverDue();
    expect(h.hook.received).toHaveLength(1);
    expect(await only(hook)).toMatchObject({ attempts: 1, sentAt: h.clock });
  });

  it('fails a URL that cannot be decrypted at once', async () => {
    const hook = await h.webhook();
    await h.queue();
    h.key = Buffer.alloc(32, 9).toString('base64');
    await h.deliverer().deliverDue();

    expect(h.hook.received).toEqual([]);
    expect(await only(hook)).toMatchObject({
      attempts: 1,
      failedAt: T0,
      error: 'Could not decrypt the URL: set it again',
    });
    expect(await webhookRow(h.db, hook)).toMatchObject({
      lastFailure: 'Could not decrypt the URL: set it again',
    });
  });

  it('deletes deliveries 30 days after they were queued, sent or not, even without a key', async () => {
    const hook = await h.webhook({ events: ['merged', 'waiting'] });
    await h.queue('sent');
    await h.deliverer().deliverDue();
    h.key = undefined;
    await h.queue('pending', 'waiting');

    h.clock = later(30 * 24 * 60 * MINUTE);
    await h.deliverer().deliverDue();
    expect(await deliveriesOf(h.db, hook)).toHaveLength(2);

    h.clock = later(30 * 24 * 60 * MINUTE + 1);
    await h.deliverer().deliverDue();
    expect(await deliveriesOf(h.db, hook)).toEqual([]);
  });
});
