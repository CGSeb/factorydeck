import { sql } from 'drizzle-orm';
import {
  bigint,
  bigserial,
  check,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
} from 'drizzle-orm/pg-core';
import { account } from './auth-schema.ts';

export const trackerConnection = pgTable(
  'tracker_connection',
  {
    id: bigserial({ mode: 'number' }).primaryKey(),
    kind: text().notNull(),
    name: text().notNull(),
    site: text().notNull(),
    defaultScope: text('default_scope').notNull(),
    email: text(),
    tokenCiphertext: text('token_ciphertext').notNull(),
    tokenSetAt: timestamp('token_set_at', { withTimezone: true }).notNull(),
    tokenSetBy: bigint('token_set_by', { mode: 'number' }).references(
      () => account.id,
      { onDelete: 'set null' },
    ),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull(),
    createdBy: bigint('created_by', { mode: 'number' }).references(
      () => account.id,
      { onDelete: 'set null' },
    ),
  },
  (table) => [
    check('tracker_connection_kind', sql`${table.kind} in ('linear', 'jira')`),
    check(
      'tracker_connection_name_check',
      sql`char_length(${table.name}) between 1 and 60`,
    ),
    uniqueIndex('tracker_connection_name_unique').on(sql`lower(${table.name})`),
  ],
);
