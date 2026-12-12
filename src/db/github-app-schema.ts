import { sql } from 'drizzle-orm';
import {
  bigint,
  check,
  integer,
  pgTable,
  text,
  timestamp,
} from 'drizzle-orm/pg-core';
import { account } from './auth-schema.ts';

export const githubApp = pgTable(
  'github_app',
  {
    host: text().primaryKey(),
    appId: bigint('app_id', { mode: 'number' }),
    slug: text(),
    name: text(),
    ownerLogin: text('owner_login'),
    ownerType: text('owner_type'),
    htmlUrl: text('html_url'),
    clientId: text('client_id'),
    privateKeyCiphertext: text('private_key_ciphertext'),
    clientSecretCiphertext: text('client_secret_ciphertext'),
    createdAt: timestamp('created_at', { withTimezone: true }),
    createdBy: bigint('created_by', { mode: 'number' }).references(
      () => account.id,
      { onDelete: 'set null' },
    ),
    removals: integer().notNull().default(0),
  },
  (table) => [
    check('github_app_host', sql`${table.host} = 'github.com'`),
    check(
      'github_app_set_together',
      sql`num_nulls(${table.appId}, ${table.slug}, ${table.name}, ${table.ownerLogin}, ${table.ownerType}, ${table.htmlUrl}, ${table.clientId}, ${table.privateKeyCiphertext}, ${table.clientSecretCiphertext}, ${table.createdAt}) in (0, 10)`,
    ),
  ],
);

export const githubAppRepository = pgTable('github_app_repository', {
  remote: text().primaryKey(),
  installationId: bigint('installation_id', { mode: 'number' }),
  checkedAt: timestamp('checked_at', { withTimezone: true }).notNull(),
});
