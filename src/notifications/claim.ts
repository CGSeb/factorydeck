import { and, asc, eq, isNull, lte } from 'drizzle-orm';
import type { Database } from '../db/client.ts';
import {
  notificationDelivery,
  notificationWebhook,
  project,
} from '../db/schema.ts';
import type { Transaction } from '../db/transaction.ts';
import type { SendResult } from './send.ts';
import { MAX_ERROR } from './send.ts';
import {
  type DeliveryEvent,
  type Message,
  type WebhookKind,
  storedEvent,
  storedKind,
} from './types.ts';

export const MAX_ATTEMPTS = 3;
const MINUTE_MS = 60_000;
export const RETRY_AFTER_FAILURE_MS = [MINUTE_MS, 5 * MINUTE_MS];
export const LAST_TRY_HOLD_MS = 10 * MINUTE_MS;
export const STOPPED_DURING_SEND =
  'Could not connect: the server stopped during the send';

export interface Target {
  webhookId: number;
  kind: WebhookKind;
  urlCiphertext: string;
  project: { id: number; name: string; slug: string };
}

export interface Claim extends Target {
  deliveryId: number;
  attempts: number;
  event: DeliveryEvent;
  message: Message;
  createdAt: Date;
}

function retryDelayMs(attempts: number): number {
  return RETRY_AFTER_FAILURE_MS[attempts - 1] ?? LAST_TRY_HOLD_MS;
}

function plus(at: Date, ms: number): Date {
  return new Date(at.getTime() + ms);
}

async function lockWebhook(tx: Transaction, webhookId: number): Promise<void> {
  await tx
    .select({ id: notificationWebhook.id })
    .from(notificationWebhook)
    .where(eq(notificationWebhook.id, webhookId))
    .for('no key update');
}

async function nextDue(tx: Transaction, webhookId: number, now: Date) {
  const d = notificationDelivery;
  const [row] = await tx
    .select({
      deliveryId: d.id,
      attempts: d.attempts,
      event: d.event,
      message: d.message,
      createdAt: d.createdAt,
      error: d.error,
      webhookId: notificationWebhook.id,
      kind: notificationWebhook.kind,
      urlCiphertext: notificationWebhook.urlCiphertext,
      projectId: project.id,
      projectName: project.name,
      projectSlug: project.slug,
    })
    .from(d)
    .innerJoin(notificationWebhook, eq(notificationWebhook.id, d.webhookId))
    .innerJoin(project, eq(project.id, notificationWebhook.projectId))
    .where(
      and(
        eq(d.webhookId, webhookId),
        isNull(d.sentAt),
        isNull(d.failedAt),
        lte(d.nextAttemptAt, now),
      ),
    )
    .orderBy(asc(d.nextAttemptAt), asc(d.id))
    .limit(1)
    .for('update', { of: d, skipLocked: true });
  return row;
}

type Due = NonNullable<Awaited<ReturnType<typeof nextDue>>>;

function claimOf(row: Due, attempts: number): Claim {
  return {
    deliveryId: row.deliveryId,
    attempts,
    event: storedEvent(row.event),
    message: row.message,
    createdAt: row.createdAt,
    webhookId: row.webhookId,
    kind: storedKind(row.kind),
    urlCiphertext: row.urlCiphertext,
    project: {
      id: row.projectId,
      name: row.projectName,
      slug: row.projectSlug,
    },
  };
}

export type ClaimResult = Claim | 'expired' | undefined;

export async function claimNext(
  db: Database,
  webhookId: number,
  now: Date,
): Promise<ClaimResult> {
  return db.transaction(async (tx) => {
    await lockWebhook(tx, webhookId);
    const row = await nextDue(tx, webhookId, now);
    if (row === undefined) return undefined;
    const d = notificationDelivery;
    if (row.attempts >= MAX_ATTEMPTS) {
      const error = row.error ?? STOPPED_DURING_SEND;
      await tx
        .update(d)
        .set({ failedAt: now, error })
        .where(eq(d.id, row.deliveryId));
      await recordOnWebhook(tx, claimOf(row, row.attempts), {
        ok: false,
        error,
        at: now,
      });
      return 'expired';
    }
    const attempts = row.attempts + 1;
    await tx
      .update(d)
      .set({ attempts, nextAttemptAt: plus(now, retryDelayMs(attempts)) })
      .where(eq(d.id, row.deliveryId));
    return claimOf(row, attempts);
  });
}

export type WebhookResult =
  { ok: true; at: Date } | { ok: false; error: string; at: Date };

export async function recordOnWebhook(
  tx: Database | Transaction,
  target: Pick<Target, 'webhookId' | 'urlCiphertext'>,
  result: WebhookResult,
): Promise<void> {
  const w = notificationWebhook;
  await tx
    .update(w)
    .set(
      result.ok
        ? { lastSuccessAt: result.at }
        : {
            lastFailureAt: result.at,
            lastFailure: result.error.slice(0, MAX_ERROR),
          },
    )
    .where(
      and(
        eq(w.id, target.webhookId),
        eq(w.urlCiphertext, target.urlCiphertext),
      ),
    );
}

function nextTry(
  claim: Claim,
  result: SendResult,
  now: Date,
): Date | undefined {
  if (result.ok || !result.retry || claim.attempts >= MAX_ATTEMPTS) {
    return undefined;
  }
  const ms =
    result.retryAfterSeconds === undefined
      ? retryDelayMs(claim.attempts)
      : result.retryAfterSeconds * 1000;
  return plus(now, ms);
}

export async function recordResult(
  db: Database,
  claim: Claim,
  result: SendResult,
  now: Date,
): Promise<void> {
  const d = notificationDelivery;
  const retryAt = nextTry(claim, result, now);
  await db.transaction(async (tx) => {
    await lockWebhook(tx, claim.webhookId);
    if (result.ok) {
      await tx
        .update(d)
        .set({ sentAt: now, nextAttemptAt: null })
        .where(eq(d.id, claim.deliveryId));
      await recordOnWebhook(tx, claim, { ok: true, at: now });
      return;
    }
    const error = result.error.slice(0, MAX_ERROR);
    if (retryAt !== undefined) {
      await tx
        .update(d)
        .set({ error, nextAttemptAt: retryAt })
        .where(eq(d.id, claim.deliveryId));
      return;
    }
    await tx
      .update(d)
      .set({ error, failedAt: now, nextAttemptAt: null })
      .where(eq(d.id, claim.deliveryId));
    await recordOnWebhook(tx, claim, { ok: false, error, at: now });
  });
}
