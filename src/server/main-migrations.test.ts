import { type Server, type Socket, connect, createServer } from 'node:net';
import { readdir } from 'node:fs/promises';
import type { PoolClient } from 'pg';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createDatabase } from '../db/client.ts';
import { createScratchDatabase, postgresUrl } from '../test/postgres.ts';
import {
  DATABASE_URL,
  type Run,
  freePort,
  start,
  waitFor,
} from '../test/server-process.ts';
import { MIGRATION_LOCK } from './migrations.ts';
import { MIGRATIONS_DIR } from './paths.ts';

const SERVER_TEST_TIMEOUT_MS = 45_000;

const running: Run[] = [];
const cleanups: (() => Promise<void>)[] = [];

afterEach(async () => {
  for (const run of running.splice(0)) {
    run.child.kill();
    await run.exited;
  }
  for (const cleanup of cleanups.splice(0).reverse()) await cleanup();
});

async function migrationCount(): Promise<number> {
  const entries = await readdir(MIGRATIONS_DIR, { withFileTypes: true });
  return entries.filter((entry) => entry.isDirectory()).length;
}

async function freshDatabase(): Promise<string> {
  const scratch = await createScratchDatabase({ migrate: false });
  cleanups.push(scratch.drop);
  return scratch.url;
}

async function serverEnv(url: string): Promise<Record<string, string>> {
  return {
    DATABASE_URL: url,
    FACTORYDECK_PORT: String(await freePort()),
  };
}

function launch(env: Record<string, string>): Run {
  const run = start(env);
  running.push(run);
  return run;
}

async function get(
  env: Record<string, string>,
  path: string,
): Promise<{ status: number; body: unknown }> {
  const response = await fetch(
    `http://127.0.0.1:${env['FACTORYDECK_PORT']}${path}`,
  );
  return { status: response.status, body: await response.json() };
}

async function rows<T>(url: string, text: string): Promise<T[]> {
  const { pool, close } = createDatabase(url);
  try {
    return (await pool.query(text)).rows as T[];
  } finally {
    await close();
  }
}

function proxyTo(target: URL, port: number): Promise<Server> {
  const sockets: Socket[] = [];
  const proxy = createServer((client) => {
    const upstream = connect(Number(target.port), target.hostname);
    sockets.push(client, upstream);
    client.pipe(upstream).pipe(client);
    client.on('error', () => upstream.destroy());
    upstream.on('error', () => client.destroy());
  });
  cleanups.push(async () => {
    for (const socket of sockets) socket.destroy();
    await new Promise((resolve) => proxy.close(resolve));
  });
  return new Promise((resolve) =>
    proxy.listen(port, '127.0.0.1', () => resolve(proxy)),
  );
}

async function waitForLockWaiter(client: PoolClient): Promise<void> {
  await vi.waitFor(
    async () => {
      const { rows: waiting } = await client.query(
        "select count(*)::int as waiting from pg_stat_activity where wait_event_type = 'Lock' and wait_event = 'advisory' and datname = current_database()",
      );
      expect(waiting).toEqual([{ waiting: 1 }]);
    },
    { timeout: 20_000, interval: 20 },
  );
}

const unreachable = { status: 'unreachable', refreshSeconds: 10 };

describe('pnpm start migrations', () => {
  it(
    'migrates a fresh database at start, then logs the setup code',
    async () => {
      const url = await freshDatabase();
      const env = await serverEnv(url);
      const run = launch(env);

      await waitFor(() => run.output().includes('Setup code'), 600);

      expect(run.output()).toMatch(
        new RegExp(
          `^FactoryDeck on http://127\\.0\\.0\\.1:${env['FACTORYDECK_PORT']}\\n` +
            `Database schema up to date \\(${await migrationCount()} migrations applied\\)\\.\\n` +
            'No account yet\\. Setup code: [A-Z2-9]{8}\\n$',
        ),
      );
      expect(await get(env, '/api/auth/state')).toEqual({
        status: 200,
        body: { setup: true },
      });
      expect(await get(env, '/api/health')).toEqual({
        status: 200,
        body: { status: 'ok', database: 'ok' },
      });
    },
    SERVER_TEST_TIMEOUT_MS,
  );

  it(
    'answers 503 and writes nothing while another server holds the migration lock',
    async () => {
      const url = await freshDatabase();
      const { pool, close } = createDatabase(url);
      const holder = await pool.connect();
      cleanups.push(async () => {
        holder.release();
        await close();
      });
      await holder.query('select pg_advisory_lock($1)', [MIGRATION_LOCK]);
      const env = await serverEnv(url);
      const run = launch(env);

      await waitFor(() => run.output().includes('FactoryDeck on'));
      await waitForLockWaiter(holder);

      expect(await get(env, '/api/health')).toEqual({
        status: 503,
        body: { status: 'degraded', database: 'migrating' },
      });
      expect(await get(env, '/api/auth/state')).toEqual({
        status: 503,
        body: unreachable,
      });
      expect(await get(env, '/api/overview?period=all&tz=UTC')).toEqual({
        status: 503,
        body: unreachable,
      });
      expect(run.output()).toBe(
        `FactoryDeck on http://127.0.0.1:${env['FACTORYDECK_PORT']}\n`,
      );
      expect(
        await rows<{ schema: string | null }>(
          url,
          "select to_regnamespace('drizzle')::text as schema",
        ),
      ).toEqual([{ schema: null }]);

      await holder.query('select pg_advisory_unlock($1)', [MIGRATION_LOCK]);
      await waitFor(() => run.output().includes('Setup code'), 600);

      expect(run.output()).toContain(
        `Database schema up to date (${await migrationCount()} migrations applied).\nNo account yet.`,
      );
      expect(await get(env, '/api/auth/state')).toEqual({
        status: 200,
        body: { setup: true },
      });
    },
    SERVER_TEST_TIMEOUT_MS,
  );

  it(
    'applies each migration once when two servers start on one database',
    async () => {
      const url = await freshDatabase();
      const first = launch(await serverEnv(url));
      const second = launch(await serverEnv(url));

      await waitFor(
        () =>
          first.output().includes('Database schema up to date') &&
          second.output().includes('Database schema up to date'),
        600,
      );

      const counts = [first, second]
        .map((run) =>
          Number(/\((\d+) migrations applied\)/.exec(run.output())?.[1]),
        )
        .sort((a, b) => a - b);
      expect(counts).toEqual([0, await migrationCount()]);
      expect(
        await rows<{ applied: number }>(
          url,
          'select count(*)::int as applied from drizzle.__drizzle_migrations',
        ),
      ).toEqual([{ applied: await migrationCount() }]);
    },
    SERVER_TEST_TIMEOUT_MS,
  );

  it(
    'listens while the database is down, then migrates it on a retry once it is up',
    async () => {
      const url = new URL(await freshDatabase());
      const proxyPort = await freePort();
      const proxied = new URL(url);
      proxied.hostname = '127.0.0.1';
      proxied.port = String(proxyPort);
      const env = await serverEnv(proxied.toString());
      const run = launch(env);

      await waitFor(() => run.output().includes('migrations pending'));
      expect(run.output()).toMatch(
        new RegExp(
          `^FactoryDeck on http://127\\.0\\.0\\.1:${env['FACTORYDECK_PORT']}\\n` +
            'Database unreachable, migrations pending: connect ECONNREFUSED 127\\.0\\.0\\.1:\\d+\\n$',
        ),
      );
      expect(await get(env, '/api/health')).toEqual({
        status: 503,
        body: { status: 'degraded', database: 'unreachable' },
      });
      expect(await get(env, '/api/auth/state')).toEqual({
        status: 503,
        body: unreachable,
      });

      await proxyTo(new URL(postgresUrl()), proxyPort);
      await waitFor(() => run.output().includes('Setup code'), 600);

      const lines = run.output().split('\n');
      expect(lines.filter((line) => line.includes('pending'))).toHaveLength(1);
      expect(lines.slice(2)).toEqual([
        `Database schema up to date (${await migrationCount()} migrations applied).`,
        expect.stringMatching(/^No account yet\. Setup code: [A-Z2-9]{8}$/),
        '',
      ]);
      expect(await get(env, '/api/auth/state')).toEqual({
        status: 200,
        body: { setup: true },
      });
    },
    SERVER_TEST_TIMEOUT_MS,
  );

  it(
    'exits with code 1 when a migration fails on a database that answers, applying none',
    async () => {
      const url = await freshDatabase();
      await rows(url, 'create table source_file (taken int)');

      const run = launch(await serverEnv(url));

      expect(await run.exited).toBe(1);
      expect(run.output()).toContain(
        'Migration failed: relation "source_file" already exists\n',
      );
      expect(run.output()).not.toContain('Database schema up to date');
      expect(
        await rows<{ table: string | null; applied: number }>(
          url,
          "select to_regclass('public.account')::text as table, (select count(*)::int from drizzle.__drizzle_migrations) as applied",
        ),
      ).toEqual([{ table: null, applied: 0 }]);
    },
    SERVER_TEST_TIMEOUT_MS,
  );

  it(
    'keeps retrying a database that does not answer',
    async () => {
      const run = launch(await serverEnv(DATABASE_URL));
      await waitFor(() => run.output().includes('migrations pending'));
      expect(run.output()).toContain(
        'Database unreachable, migrations pending: connect ECONNREFUSED 127.0.0.1:1\n',
      );
      expect(run.child.exitCode).toBeNull();
    },
    SERVER_TEST_TIMEOUT_MS,
  );

  it(
    'keeps retrying a missing database instead of exiting',
    async () => {
      const scratch = await createScratchDatabase({ migrate: false });
      cleanups.push(scratch.drop);
      await rows(postgresUrl(), `drop database ${scratch.name}`);
      const run = launch(await serverEnv(scratch.url));
      await waitFor(() => run.output().includes('migrations pending'));
      expect(run.output()).toMatch(
        new RegExp(
          `Database unreachable, migrations pending: .*${scratch.name}.*\\n$`,
        ),
      );

      await rows(postgresUrl(), `create database ${scratch.name}`);
      await waitFor(() => run.output().includes('Setup code'), 600);

      expect(run.output()).not.toContain('Migration failed');
      expect(run.output().match(/migrations pending/g)).toHaveLength(1);
      expect(run.output()).toContain(
        `Database schema up to date (${await migrationCount()} migrations applied).`,
      );
      expect(run.child.exitCode).toBeNull();
    },
    SERVER_TEST_TIMEOUT_MS,
  );
});
