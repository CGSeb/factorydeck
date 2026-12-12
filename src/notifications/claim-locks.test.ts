import { eq, sql } from 'drizzle-orm';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  CONNECTION_TIMEOUT_MS,
  type Database,
  createDatabase,
} from '../db/client.ts';
import { notificationDelivery, notificationWebhook } from '../db/schema.ts';
import { createScratchDatabase } from '../test/postgres.ts';
import {
  T0,
  addProject,
  addWebhook,
  deliveriesOf,
  message,
} from '../test/webhooks.ts';
import { type Claim, MAX_ATTEMPTS, claimNext, recordResult } from './claim.ts';
import { queueNotification } from './queue.ts';
import { webhookStore } from './webhook-store.ts';

const POOL_SIZE = 4;

let db: Database;
let close: () => Promise<void>;

beforeEach(async () => {
  const scratch = await createScratchDatabase({ linkRoots: false });
  const pool = createDatabase(scratch.url, CONNECTION_TIMEOUT_MS, POOL_SIZE);
  db = pool.db;
  close = async () => {
    await pool.close();
    await scratch.drop();
  };
});

afterEach(async () => {
  await close();
});

function waitersIn(result: unknown): number {
  if (typeof result !== 'object' || result === null) return 0;
  if (!('rows' in result) || !Array.isArray(result.rows)) return 0;
  const first: unknown = result.rows[0];
  return typeof first === 'object' && first !== null && 'waiting' in first
    ? Number(first.waiting)
    : 0;
}

async function waitForWaiters(
  tx: Pick<Database, 'execute'>,
  count: number,
): Promise<void> {
  for (let attempt = 0; attempt < 300; attempt += 1) {
    await tx.execute(sql`select pg_stat_clear_snapshot()`);
    const result: unknown = await tx.execute(
      sql`select count(*)::int as waiting from pg_stat_activity
          where wait_event_type = 'Lock' and datname = current_database()`,
    );
    if (waitersIn(result) >= count) return;
    await new Promise((done) => setTimeout(done, 10));
  }
  throw new Error(`Fewer than ${String(count)} requests waited on the lock`);
}

async function queuedWebhook(): Promise<{
  projectId: number;
  webhookId: number;
}> {
  const projectId = await addProject(db);
  const webhookId = await addWebhook(db, projectId);
  await queueNotification(
    db,
    { projectId, event: 'merged', key: '12', message: message(), at: T0 },
    T0,
  );
  return { projectId, webhookId };
}

async function behindTurningOff(
  ids: { projectId: number; webhookId: number },
  recording: () => Promise<unknown>,
): Promise<PromiseSettledResult<unknown>[]> {
  const store = webhookStore(db, () => T0);
  let turnedOff: Promise<unknown> | undefined;
  let recorded: Promise<unknown> | undefined;
  await db.transaction(async (tx) => {
    await tx
      .select()
      .from(notificationWebhook)
      .where(eq(notificationWebhook.id, ids.webhookId))
      .for('update');
    turnedOff = store.update(ids.projectId, ids.webhookId, {
      fields: { enabled: false },
      urlCiphertext: undefined,
    });
    await waitForWaiters(tx, 1);
    recorded = recording();
    await waitForWaiters(tx, 2);
  });
  return Promise.allSettled([turnedOff, recorded]);
}

describe('recording a result while the webhook is turned off', () => {
  it('lets both transactions finish when a send result is recorded', async () => {
    const ids = await queuedWebhook();
    const claim = await claimNext(db, ids.webhookId, T0);
    if (claim === undefined || claim === 'expired') throw new Error('No claim');

    const settled = await behindTurningOff(ids, () =>
      recordResult(db, claim satisfies Claim, { ok: true }, T0),
    );

    expect(settled.map((result) => result.status)).toEqual([
      'fulfilled',
      'fulfilled',
    ]);
    expect(await deliveriesOf(db, ids.webhookId)).toEqual([]);
  });

  it('lets both transactions finish when a lost last try is marked failed', async () => {
    const ids = await queuedWebhook();
    await db
      .update(notificationDelivery)
      .set({ attempts: MAX_ATTEMPTS, error: 'HTTP 500' })
      .where(eq(notificationDelivery.webhookId, ids.webhookId));

    const settled = await behindTurningOff(ids, () =>
      claimNext(db, ids.webhookId, T0),
    );

    expect(settled.map((result) => result.status)).toEqual([
      'fulfilled',
      'fulfilled',
    ]);
    expect(await deliveriesOf(db, ids.webhookId)).toEqual([]);
  });
});
