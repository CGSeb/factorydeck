import { and, isNull, lt, lte } from 'drizzle-orm';
import type { Database } from '../db/client.ts';
import { notificationDelivery } from '../db/schema.ts';
import { type SecretKey, decryptSecret } from '../team/token-cipher.ts';
import { type Claim, claimNext, recordResult } from './claim.ts';
import { requestBody } from './formats.ts';
import { type Sender, send } from './send.ts';
import { UNDECRYPTABLE } from './types.ts';

export const MAX_PARALLEL_WEBHOOKS = 10;
export const KEEP_DELIVERIES_MS = 30 * 24 * 60 * 60 * 1000;
export const DELIVERY_INTERVAL_MS = 5000;

export interface DeliveryOptions {
  db: Database;
  secretKey: () => SecretKey;
  sender: Sender;
  publicUrl: () => string | undefined;
  now?: () => Date;
}

export interface Deliveries {
  startDue: () => Promise<Promise<void>[]>;
  deliverDue: () => Promise<void>;
  sendClaim: (claim: Claim) => Promise<void>;
  idle: () => Promise<void>;
}

async function dueWebhooks(db: Database, now: Date): Promise<number[]> {
  const d = notificationDelivery;
  const rows = await db
    .selectDistinct({ webhookId: d.webhookId })
    .from(d)
    .where(and(isNull(d.sentAt), isNull(d.failedAt), lte(d.nextAttemptAt, now)))
    .orderBy(d.webhookId);
  return rows.map((row) => row.webhookId);
}

export async function purgeDeliveries(db: Database, now: Date): Promise<void> {
  const before = new Date(now.getTime() - KEEP_DELIVERIES_MS);
  await db
    .delete(notificationDelivery)
    .where(lt(notificationDelivery.createdAt, before));
}

function webhookUrl(key: SecretKey, claim: Claim): string | undefined {
  return key.status === 'ok'
    ? decryptSecret(
        key.key,
        { kind: 'notification-webhook', projectId: claim.project.id },
        claim.urlCiphertext,
      )
    : undefined;
}

export function deliveries(options: DeliveryOptions): Deliveries {
  const now = options.now ?? (() => new Date());
  const active = new Map<number, Promise<void>>();

  async function sendClaim(claim: Claim): Promise<void> {
    const url = webhookUrl(options.secretKey(), claim);
    const result =
      url === undefined
        ? ({ ok: false, error: UNDECRYPTABLE, retry: false } as const)
        : await send(
            options.sender,
            url,
            requestBody({
              ...claim,
              publicUrl: options.publicUrl(),
              at: claim.createdAt,
            }),
          );
    await recordResult(options.db, claim, result, now());
  }

  async function drain(webhookId: number): Promise<void> {
    for (;;) {
      if (options.secretKey().status !== 'ok') return;
      const claim = await claimNext(options.db, webhookId, now());
      if (claim === undefined) return;
      if (claim !== 'expired') await sendClaim(claim);
    }
  }

  function start(webhookId: number): Promise<void> {
    const running = drain(webhookId).finally(() => active.delete(webhookId));
    active.set(webhookId, running);
    return running;
  }

  async function startDue(): Promise<Promise<void>[]> {
    await purgeDeliveries(options.db, now());
    if (options.secretKey().status !== 'ok') return [];
    const started: Promise<void>[] = [];
    for (const webhookId of await dueWebhooks(options.db, now())) {
      if (active.size >= MAX_PARALLEL_WEBHOOKS) break;
      if (!active.has(webhookId)) started.push(start(webhookId));
    }
    return started;
  }

  return {
    startDue,
    deliverDue: async () => {
      await Promise.all(await startDue());
    },
    sendClaim,
    idle: async () => {
      await Promise.allSettled(active.values());
    },
  };
}
