import { cp, mkdir, mkdtemp, readdir, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { PoolClient } from 'pg';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createDatabase } from '../db/client.ts';
import { createScratchDatabase } from '../test/postgres.ts';
import {
  MIGRATION_LOCK,
  MIGRATION_RETRY_MS,
  applyMigrations,
  errorMessage,
  migrateUntilApplied,
} from './migrations.ts';
import { MIGRATIONS_DIR } from './paths.ts';

const MIGRATION_TEST_TIMEOUT_MS = 30_000;

const drops: (() => Promise<void>)[] = [];

afterEach(async () => {
  for (const drop of drops.splice(0)) await drop();
});

async function freshDatabase(): Promise<string> {
  const scratch = await createScratchDatabase({ migrate: false });
  drops.push(scratch.drop);
  return scratch.url;
}

async function migrationCount(): Promise<number> {
  const entries = await readdir(MIGRATIONS_DIR, { withFileTypes: true });
  return entries.filter((entry) => entry.isDirectory()).length;
}

async function query<T>(url: string, text: string): Promise<T[]> {
  const { pool, close } = createDatabase(url);
  try {
    return (await pool.query(text)).rows as T[];
  } finally {
    await close();
  }
}

async function waitForLockWaiter(client: PoolClient): Promise<void> {
  await vi.waitFor(
    async () => {
      const { rows } = await client.query(
        "select count(*)::int as waiting from pg_stat_activity where wait_event_type = 'Lock' and wait_event = 'advisory' and datname = current_database()",
      );
      expect(rows).toEqual([{ waiting: 1 }]);
    },
    { timeout: 10_000, interval: 10 },
  );
}

describe('applyMigrations', () => {
  it(
    'migrates a fresh database, then finds nothing pending',
    async () => {
      const url = await freshDatabase();
      const all = await migrationCount();
      expect(all).toBeGreaterThan(0);

      expect(await applyMigrations(url, MIGRATIONS_DIR)).toBe(all);
      expect(
        await query<{ table: string | null }>(
          url,
          "select to_regclass('public.account')::text as table",
        ),
      ).toEqual([{ table: 'account' }]);
      expect(await applyMigrations(url, MIGRATIONS_DIR)).toBe(0);
    },
    MIGRATION_TEST_TIMEOUT_MS,
  );

  it(
    'applies each migration once when two runs start together',
    async () => {
      const url = await freshDatabase();
      const all = await migrationCount();

      const counts = await Promise.all([
        applyMigrations(url, MIGRATIONS_DIR),
        applyMigrations(url, MIGRATIONS_DIR),
      ]);

      expect([...counts].sort((a, b) => a - b)).toEqual([0, all]);
      expect(
        await query<{ applied: number }>(
          url,
          'select count(*)::int as applied from drizzle.__drizzle_migrations',
        ),
      ).toEqual([{ applied: all }]);
    },
    MIGRATION_TEST_TIMEOUT_MS,
  );

  it(
    'waits for the lock another session holds',
    async () => {
      const url = await freshDatabase();
      const { pool, close } = createDatabase(url);
      const holder = await pool.connect();
      try {
        await holder.query('select pg_advisory_lock($1)', [MIGRATION_LOCK]);
        let finished = false;
        const run = applyMigrations(url, MIGRATIONS_DIR).finally(() => {
          finished = true;
        });
        await waitForLockWaiter(holder);
        expect(finished).toBe(false);
        await holder.query('select pg_advisory_unlock($1)', [MIGRATION_LOCK]);
        expect(await run).toBe(await migrationCount());
      } finally {
        holder.release();
        await close();
      }
    },
    MIGRATION_TEST_TIMEOUT_MS,
  );

  it(
    'rolls every pending migration back when one fails',
    async () => {
      const url = await freshDatabase();
      const folder = await mkdtemp(join(tmpdir(), 'factorydeck-migrations-'));
      await cp(MIGRATIONS_DIR, folder, { recursive: true });
      await mkdir(join(folder, '29991231235959_failing'));
      await writeFile(
        join(folder, '29991231235959_failing', 'migration.sql'),
        'select 1 / 0;',
      );

      const failure: unknown = await applyMigrations(url, folder).catch(
        (error: unknown) => error,
      );
      expect(errorMessage(failure)).toBe('division by zero');
      expect(
        await query<{ table: string | null; applied: number }>(
          url,
          "select to_regclass('public.account')::text as table, (select count(*)::int from drizzle.__drizzle_migrations) as applied",
        ),
      ).toEqual([{ table: null, applied: 0 }]);
    },
    MIGRATION_TEST_TIMEOUT_MS,
  );
});

describe('migrateUntilApplied', () => {
  it('retries every 5 seconds by default', () => {
    expect(MIGRATION_RETRY_MS).toBe(5000);
  });

  it('retries while the database does not answer, logging each new message once', async () => {
    const failures = ['connect ECONNREFUSED', 'connect ECONNREFUSED', 'gone'];
    const logged: string[] = [];
    let attempts = 0;
    const result = await migrateUntilApplied({
      apply: () => {
        const failure = failures[attempts++];
        return failure === undefined
          ? Promise.resolve(3)
          : Promise.reject(new Error(failure));
      },
      databaseAnswers: () => Promise.resolve(false),
      onUnreachable: (message) => logged.push(message),
      retryMs: 1,
    });

    expect(result).toEqual({ status: 'applied', applied: 3 });
    expect(attempts).toBe(4);
    expect(logged).toEqual(['connect ECONNREFUSED', 'gone']);
  });

  it('waits the retry delay after the end of a failed attempt', async () => {
    const starts: number[] = [];
    let ended = 0;
    await migrateUntilApplied({
      apply: async () => {
        starts.push(performance.now());
        if (starts.length === 1) {
          // real-time-ok: a failed attempt ends after a real delay, and the retry must start after it; the order of the two times is the proof
          await new Promise((resolve) => setTimeout(resolve, 100));
          ended = performance.now();
          throw new Error('down');
        }
        return 0;
      },
      databaseAnswers: () => Promise.resolve(false),
      onUnreachable: () => undefined,
      retryMs: 200,
    });

    expect((starts[1] ?? 0) - ended).toBeGreaterThanOrEqual(195);
  });

  it('reports a failure without retrying when the database answers', async () => {
    let attempts = 0;
    const logged: string[] = [];
    const result = await migrateUntilApplied({
      apply: () => {
        attempts++;
        return Promise.reject(new Error('syntax error'));
      },
      databaseAnswers: () => Promise.resolve(true),
      onUnreachable: (message) => logged.push(message),
      retryMs: 1,
    });

    expect(result).toEqual({ status: 'failed', message: 'syntax error' });
    expect(attempts).toBe(1);
    expect(logged).toEqual([]);
  });
});

describe('errorMessage', () => {
  it('reads the first error of an aggregate without a message', () => {
    expect(
      errorMessage(new AggregateError([new Error('connect ECONNREFUSED')])),
    ).toBe('connect ECONNREFUSED');
  });

  it('reads the cause of a wrapped query error', () => {
    expect(
      errorMessage(
        new Error('Failed query: select 1', {
          cause: new Error('division by zero'),
        }),
      ),
    ).toBe('division by zero');
  });

  it('falls back to the error code, then to the text of a non-error', () => {
    expect(
      errorMessage(Object.assign(new Error(''), { code: 'ECONNRESET' })),
    ).toBe('ECONNRESET');
    expect(errorMessage('plain')).toBe('plain');
  });
});
