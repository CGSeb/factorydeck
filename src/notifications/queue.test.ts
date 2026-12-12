import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { Database } from '../db/client.ts';
import { createTestDatabase } from '../test/postgres.ts';
import {
  T0,
  addProject,
  addWebhook,
  deliveriesOf,
  later,
  message,
} from '../test/webhooks.ts';
import { MAX_DATA_BYTES } from './message.ts';
import { queueNotification } from './queue.ts';
import type { Message } from './types.ts';

let db: Database;
let close: () => Promise<void>;
let projectId: number;

beforeEach(async () => {
  ({ db, close } = await createTestDatabase({ linkRoots: false }));
  projectId = await addProject(db);
});

afterEach(async () => {
  await close();
});

function queue(
  overrides: Partial<Parameters<typeof queueNotification>[1]> = {},
): Promise<number> {
  return queueNotification(
    db,
    {
      projectId,
      event: 'merged',
      key: '12',
      message: message(),
      at: later(60_000),
      ...overrides,
    },
    later(120_000),
  );
}

describe('queueNotification', () => {
  it('adds one delivery per enabled webhook subscribed to the event, due at once', async () => {
    const hook = await addWebhook(db, projectId, {
      events: ['merged', 'waiting'],
    });

    expect(await queue()).toBe(1);
    expect(await deliveriesOf(db)).toMatchObject([
      {
        webhookId: hook,
        event: 'merged',
        eventKey: '12',
        message: message(),
        createdAt: later(120_000),
        attempts: 0,
        nextAttemptAt: later(120_000),
        sentAt: null,
        failedAt: null,
        error: null,
      },
    ]);
  });

  it('skips a webhook turned off, without the event, created after the event or holding a skipped event', async () => {
    await addWebhook(db, projectId, { enabled: false });
    await addWebhook(db, projectId, { events: ['waiting'] });
    await addWebhook(db, projectId, { createdAt: later(60_001) });
    await addWebhook(db, projectId, { events: ['merged', 'job-failed'] });
    const kept = await addWebhook(db, projectId, { createdAt: later(60_000) });

    expect(await queue({ skipSubscribersOf: ['job-failed'] })).toBe(1);
    expect((await deliveriesOf(db)).map((row) => row.webhookId)).toEqual([
      kept,
    ]);
  });

  it('skips the webhooks of other projects', async () => {
    const other = await addProject(db, 'other', 'Other');
    await addWebhook(db, other);

    expect(await queue()).toBe(0);
  });

  it('queues the same key once per event, and the same event and key once', async () => {
    const hook = await addWebhook(db, projectId, {
      events: ['merged', 'waiting'],
    });

    expect(await queue()).toBe(1);
    expect(await queue({ event: 'waiting' })).toBe(1);
    expect(await queue()).toBe(0);
    expect(
      (await deliveriesOf(db, hook)).map((row) => [row.event, row.eventKey]),
    ).toEqual([
      ['merged', '12'],
      ['waiting', '12'],
    ]);
  });

  it('queues in the caller transaction, so a rollback queues nothing', async () => {
    await addWebhook(db, projectId);
    await expect(
      db.transaction(async (tx) => {
        await queueNotification(tx, {
          projectId,
          event: 'merged',
          key: '12',
          message: message(),
          at: T0,
        });
        throw new Error('rolled back');
      }),
    ).rejects.toThrow('rolled back');
    expect(await deliveriesOf(db)).toEqual([]);
  });

  const tooBig: [string, Partial<Message>][] = [
    ['a title over 200 characters', { title: 't'.repeat(201) }],
    ['more than 20 lines', { lines: Array.from({ length: 21 }, () => 'l') }],
    ['a line over 500 characters', { lines: ['l'.repeat(501)] }],
    [
      'more than 5 links',
      {
        links: Array.from({ length: 6 }, () => ({
          label: 'x',
          url: 'https://example.test',
        })),
      },
    ],
    ['a link URL that is not absolute', { links: [{ label: 'x', url: '/x' }] }],
    ['a link path not starting with /', { links: [{ label: 'x', path: 'x' }] }],
    ['data over 8 KB', { data: { text: 'd'.repeat(MAX_DATA_BYTES) } }],
  ];

  it.each(tooBig)('throws on %s', async (_name, change) => {
    await addWebhook(db, projectId);
    await expect(
      queue({ message: { ...message(), ...change } }),
    ).rejects.toThrow('Notification message out of bounds');
    expect(await deliveriesOf(db)).toEqual([]);
  });

  it('accepts a message at its bounds', async () => {
    await addWebhook(db, projectId);
    const data = { text: '' };
    data.text = 'd'.repeat(MAX_DATA_BYTES - JSON.stringify(data).length);
    const full: Message = {
      title: 't'.repeat(200),
      lines: Array.from({ length: 20 }, () => 'l'.repeat(500)),
      links: Array.from({ length: 5 }, (_, index) =>
        index % 2 === 0
          ? { label: 'x', url: 'https://example.test/x' }
          : { label: 'y', path: '/features/ENG-123?project=shop' },
      ),
      data,
    };

    expect(await queue({ message: full })).toBe(1);
  });

  it('throws on an empty key, a key over 300 characters, or an unknown event', async () => {
    await expect(queue({ key: '' })).rejects.toThrow('event key');
    await expect(queue({ key: 'k'.repeat(301) })).rejects.toThrow('event key');
    await expect(queue({ event: 'test' as never })).rejects.toThrow('event');
    await expect(
      queue({ skipSubscribersOf: ['nope' as never] }),
    ).rejects.toThrow('event');
  });
});
