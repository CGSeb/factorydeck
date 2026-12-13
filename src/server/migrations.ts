import { setTimeout as delay } from 'node:timers/promises';
import { sql } from 'drizzle-orm';
import { type NodePgDatabase, drizzle } from 'drizzle-orm/node-postgres';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { readMigrationFiles } from 'drizzle-orm/migrator';
import pg from 'pg';
import { CONNECTION_TIMEOUT_MS } from '../db/client.ts';
import type { DatabaseCheck } from './health.ts';

export const MIGRATION_LOCK = 4_317_288;

export const MIGRATION_RETRY_MS = 5000;

async function appliedCount(db: NodePgDatabase): Promise<number> {
  const table = await db.execute<{ present: boolean }>(
    sql`select to_regclass('drizzle.__drizzle_migrations') is not null as present`,
  );
  if (table.rows[0]?.present !== true) return 0;
  const counted = await db.execute<{ applied: number }>(
    sql`select count(*)::int as applied from drizzle.__drizzle_migrations`,
  );
  return counted.rows[0]?.applied ?? 0;
}

export interface RenamedMigration {
  from: string;
  to: string;
}

/**
 * Drizzle knows an applied migration by its folder name. A branch that was
 * migrated before a rebase regenerated its migration under a new name would
 * otherwise run the same SQL a second time; a row whose name left the folder
 * takes the new name when its hash matches a migration not yet applied.
 */
async function renameMovedMigrations(
  db: NodePgDatabase,
  folder: string,
): Promise<RenamedMigration[]> {
  const table = await db.execute<{ present: boolean }>(
    sql`select to_regclass('drizzle.__drizzle_migrations') is not null as present`,
  );
  if (table.rows[0]?.present !== true) return [];
  const applied = await db.execute<{
    id: number;
    name: string | null;
    hash: string;
  }>(sql`select id, name, hash from drizzle.__drizzle_migrations order by id`);
  const local = readMigrationFiles({ migrationsFolder: folder });
  const localNames = new Set(local.map((migration) => migration.name));
  const appliedNames = new Set(applied.rows.map((row) => row.name));
  const pending = local.filter(
    (migration) => !appliedNames.has(migration.name),
  );
  const renamed: RenamedMigration[] = [];
  for (const row of applied.rows) {
    if (row.name === null || localNames.has(row.name)) continue;
    const index = pending.findIndex((migration) => migration.hash === row.hash);
    const match = pending[index];
    if (match === undefined) continue;
    pending.splice(index, 1);
    await db.execute(
      sql`update drizzle.__drizzle_migrations set name = ${match.name}, created_at = ${match.folderMillis} where id = ${row.id}`,
    );
    renamed.push({ from: row.name, to: match.name });
  }
  return renamed;
}

export async function applyMigrations(
  url: string,
  folder: string,
  onRenamed: (renamed: RenamedMigration) => void = () => undefined,
): Promise<number> {
  const client = new pg.Client({
    connectionString: url,
    connectionTimeoutMillis: CONNECTION_TIMEOUT_MS,
  });
  client.on('error', () => undefined);
  try {
    await client.connect();
    const db = drizzle({ client });
    await db.execute(sql`select pg_advisory_lock(${MIGRATION_LOCK})`);
    for (const renamed of await renameMovedMigrations(db, folder)) {
      onRenamed(renamed);
    }
    const before = await appliedCount(db);
    await migrate(db, { migrationsFolder: folder });
    return (await appliedCount(db)) - before;
  } finally {
    await client.end().catch(() => undefined);
  }
}

export function errorMessage(error: unknown): string {
  if (error instanceof AggregateError && error.message === '') {
    return errorMessage(error.errors[0]);
  }
  if (error instanceof Error) {
    if (error.cause instanceof Error) return errorMessage(error.cause);
    if (error.message !== '') return error.message;
    const code = (error as NodeJS.ErrnoException).code;
    return code ?? error.name;
  }
  return String(error);
}

export type MigrationResult =
  | { status: 'applied'; applied: number }
  | { status: 'failed'; message: string };

export interface MigrationLoopOptions {
  apply: () => Promise<number>;
  databaseAnswers: DatabaseCheck;
  onUnreachable: (message: string) => void;
  retryMs?: number;
}

export async function migrateUntilApplied({
  apply,
  databaseAnswers,
  onUnreachable,
  retryMs = MIGRATION_RETRY_MS,
}: MigrationLoopOptions): Promise<MigrationResult> {
  let last: string | undefined;
  for (;;) {
    try {
      return { status: 'applied', applied: await apply() };
    } catch (error) {
      const message = errorMessage(error);
      if (await databaseAnswers()) return { status: 'failed', message };
      if (message !== last) onUnreachable(message);
      last = message;
    }
    await delay(retryMs);
  }
}
