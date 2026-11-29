import { setTimeout as delay } from 'node:timers/promises';
import { sql } from 'drizzle-orm';
import { type NodePgDatabase, drizzle } from 'drizzle-orm/node-postgres';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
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

export async function applyMigrations(
  url: string,
  folder: string,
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
