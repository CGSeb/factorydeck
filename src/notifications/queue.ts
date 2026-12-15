import { sql } from 'drizzle-orm';
import type { Database } from '../db/client.ts';
import type { Transaction } from '../db/transaction.ts';
import { isRecord } from '../team/token-check.ts';
import { assertEventKey, assertMessage } from './message.ts';
import { type Message, type NotificationEvent, isEvent } from './types.ts';

export interface QueuedNotification {
  projectId: number;
  event: NotificationEvent;
  key: string;
  message: Message;
  at: Date;
  skipSubscribersOf?: readonly NotificationEvent[];
}

function assertEvents(events: readonly unknown[]): void {
  if (!events.every(isEvent)) {
    throw new Error('Notification event must be one of the event names');
  }
}

export async function queueNotification(
  tx: Database | Transaction,
  queued: QueuedNotification,
  now: Date = new Date(),
): Promise<number> {
  const skipped = queued.skipSubscribersOf ?? [];
  assertEvents([queued.event, ...skipped]);
  assertEventKey(queued.key);
  assertMessage(queued.message);
  const result: unknown = await tx.execute(sql`
    insert into notification_delivery
      (webhook_id, event, event_key, message, created_at, attempts, next_attempt_at)
    select w.id, ${queued.event}, ${queued.key}, ${JSON.stringify(queued.message)}::jsonb,
      ${now.toISOString()}::timestamptz, 0, ${now.toISOString()}::timestamptz
    from notification_webhook w
    where w.project_id = ${queued.projectId}
      and w.enabled
      and ${queued.event} = any(w.events)
      and w.created_at <= ${queued.at.toISOString()}::timestamptz
      and not (w.events && ${`{${skipped.join(',')}}`}::text[])
    order by w.id
    on conflict (webhook_id, event, event_key) do nothing
    returning id`);
  const rows = isRecord(result) ? result['rows'] : undefined;
  return Array.isArray(rows) ? rows.length : 0;
}
