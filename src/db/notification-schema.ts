import { sql } from 'drizzle-orm';
import {
  bigint,
  bigserial,
  boolean,
  check,
  index,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
  unique,
} from 'drizzle-orm/pg-core';
import { account } from './auth-schema.ts';
import type { Message } from '../notifications/types.ts';
import { project } from './project-schema.ts';

export const notificationWebhook = pgTable(
  'notification_webhook',
  {
    id: bigserial({ mode: 'number' }).primaryKey(),
    projectId: bigint('project_id', { mode: 'number' })
      .notNull()
      .references(() => project.id, { onDelete: 'cascade' }),
    kind: text().notNull(),
    name: text().notNull(),
    urlCiphertext: text('url_ciphertext').notNull(),
    urlHint: text('url_hint').notNull(),
    events: text().array().notNull(),
    enabled: boolean().notNull().default(true),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull(),
    createdBy: bigint('created_by', { mode: 'number' }).references(
      () => account.id,
      { onDelete: 'set null' },
    ),
    lastSuccessAt: timestamp('last_success_at', { withTimezone: true }),
    lastFailureAt: timestamp('last_failure_at', { withTimezone: true }),
    lastFailure: text('last_failure'),
  },
  (table) => [
    index('notification_webhook_project_idx').on(table.projectId),
    check(
      'notification_webhook_kind',
      sql`${table.kind} in ('slack', 'discord', 'generic')`,
    ),
    check(
      'notification_webhook_name',
      sql`char_length(${table.name}) between 1 and 60`,
    ),
    check(
      'notification_webhook_url_hint',
      sql`char_length(${table.urlHint}) <= 120`,
    ),
    check(
      'notification_webhook_events',
      sql`cardinality(${table.events}) > 0 and ${table.events} <@ array['job-failed', 'merged', 'merge-refused', 'waiting']::text[]`,
    ),
    check(
      'notification_webhook_last_failure',
      sql`char_length(${table.lastFailure}) <= 200`,
    ),
  ],
);

export const notificationDelivery = pgTable(
  'notification_delivery',
  {
    id: bigserial({ mode: 'number' }).primaryKey(),
    webhookId: bigint('webhook_id', { mode: 'number' })
      .notNull()
      .references(() => notificationWebhook.id, { onDelete: 'cascade' }),
    event: text().notNull(),
    eventKey: text('event_key').notNull(),
    message: jsonb().$type<Message>().notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull(),
    attempts: integer().notNull().default(0),
    nextAttemptAt: timestamp('next_attempt_at', { withTimezone: true }),
    sentAt: timestamp('sent_at', { withTimezone: true }),
    failedAt: timestamp('failed_at', { withTimezone: true }),
    error: text(),
  },
  (table) => [
    unique('notification_delivery_key').on(
      table.webhookId,
      table.event,
      table.eventKey,
    ),
    index('notification_delivery_due_idx')
      .on(table.nextAttemptAt)
      .where(sql`${table.sentAt} is null and ${table.failedAt} is null`),
    index('notification_delivery_created_idx').on(table.createdAt),
    check(
      'notification_delivery_event',
      sql`${table.event} in ('job-failed', 'merged', 'merge-refused', 'waiting', 'test')`,
    ),
    check(
      'notification_delivery_event_key_length',
      sql`char_length(${table.eventKey}) between 1 and 300`,
    ),
    check(
      'notification_delivery_attempts',
      sql`${table.attempts} between 0 and 3`,
    ),
    check(
      'notification_delivery_error',
      sql`char_length(${table.error}) <= 200`,
    ),
  ],
);
