import { spawnSync } from 'node:child_process';
import { setTimeout as delay } from 'node:timers/promises';
import pg from 'pg';
import { afterEach, describe, expect, inject, it, vi } from 'vitest';
import { createScratchDatabase, postgresUrl } from './postgres.ts';
import {
  dropRunDatabases,
  holdLease,
  newRunId,
  runOf,
  scratchName,
  sweepStaleDatabases,
} from './scratch-runs.ts';

const SLOWEST_ATTEMPT_MS = 30_000;
const HELD_LOCK_MS = 200;
const SLOW_DROP_WAIT_MS = 45_000;
const SLOW_DROP_TEST_TIMEOUT_MS = 90_000;
const SAFETY_MARGIN_MS = 10_000;

vi.setConfig({ testTimeout: SLOW_DROP_TEST_TIMEOUT_MS });

const created: string[] = [];

async function query<T extends pg.QueryResultRow>(
  text: string,
  values: unknown[] = [],
): Promise<T[]> {
  const admin = new pg.Client({ connectionString: postgresUrl() });
  await admin.connect();
  try {
    return (await admin.query<T>(text, values)).rows;
  } finally {
    await admin.end();
  }
}

/** The id of a run whose process has exited. */
function deadRunId(): string {
  return newRunId(spawnSync(process.execPath, ['--eval', '']).pid);
}

async function createDatabaseOf(run: string): Promise<string> {
  const name = scratchName('test', run);
  created.push(name);
  await query(`create database ${name}`);
  return name;
}

async function exists(name: string): Promise<boolean> {
  const rows = await query('select 1 from pg_database where datname = $1', [
    name,
  ]);
  return rows.length === 1;
}

async function connectTo(name: string): Promise<pg.Client> {
  const url = new URL(postgresUrl());
  url.pathname = `/${name}`;
  const session = new pg.Client({ connectionString: url.toString() });
  session.on('error', () => undefined);
  await session.connect();
  return session;
}

async function holdBackDrop(
  name: string,
  ms: number,
): Promise<{ over: Promise<void> }> {
  const blocker = new pg.Client({ connectionString: postgresUrl() });
  await blocker.connect();
  await blocker.query('begin');
  await blocker.query(`comment on database ${name} is 'busy'`);
  // real-time-ok: holds the database busy for a real interval, so a drop must wait for it
  return { over: delay(ms).then(() => blocker.end()) };
}

function sweep(...names: string[]) {
  return sweepStaleDatabases(postgresUrl(), {
    confirmMs: 0,
    among: (name) => names.includes(name),
  });
}

afterEach(async () => {
  for (const name of created.splice(0)) {
    await query(`drop database if exists ${name} with (force)`);
  }
});

describe('scratch database names', () => {
  it('carry their run within the length PostgreSQL keeps', () => {
    const run = newRunId();
    for (const kind of ['test', 'building'] as const) {
      const name = scratchName(kind, run);
      expect(runOf(name)).toBe(run);
      expect(name.length).toBeLessThanOrEqual(63);
    }
  });

  it('are never taken for a run database without a run', () => {
    expect(runOf(scratchName('test', ''))).toBeUndefined();
    for (const name of [
      'factorydeck',
      'factorydeck_demo_4318',
      'factorydeck_template_plain_0123456789abcdef',
    ]) {
      expect(runOf(name)).toBeUndefined();
    }
  });

  it('carry the run of the test run that creates them', async () => {
    const scratch = await createScratchDatabase({ migrate: false });
    try {
      expect(inject('testRun')).not.toBe('');
      expect(runOf(new URL(scratch.url).pathname.slice(1))).toBe(
        inject('testRun'),
      );
    } finally {
      await scratch.drop();
    }
  });
});

describe('the time allowances of the slow drop test', () => {
  it('leave a margin over the slowest drop attempt', () => {
    expect(SLOW_DROP_WAIT_MS).toBeGreaterThanOrEqual(
      SLOWEST_ATTEMPT_MS + SAFETY_MARGIN_MS,
    );
    expect(SLOW_DROP_TEST_TIMEOUT_MS).toBeGreaterThanOrEqual(SLOW_DROP_WAIT_MS);
  });
});

// Other test runs on the server may sweep the databases of the dead runs below at any time, so those are only checked to be gone.
describe('the sweep of stale scratch databases', () => {
  it('drops the database of a run that holds no lease', async () => {
    const name = await createDatabaseOf(deadRunId());
    await sweep(name);
    expect(await exists(name)).toBe(false);
  });

  it('keeps the database of a live run, even with no session on it', async () => {
    const run = deadRunId();
    const lease = await holdLease(postgresUrl(), run);
    let slowDrop: { over: Promise<void> } | undefined;
    try {
      const name = await createDatabaseOf(run);
      expect(await sweep(name)).toEqual({ dropped: [], remaining: 0 });
      expect(await exists(name)).toBe(true);
      slowDrop = await holdBackDrop(name, HELD_LOCK_MS);
      await lease.release();
      await expect
        .poll(
          async () => {
            await sweep(name);
            return exists(name);
          },
          { timeout: SLOW_DROP_WAIT_MS },
        )
        .toBe(false);
    } finally {
      await slowDrop?.over;
      await lease.release();
    }
  });

  it('keeps the database of a live run whose lease the server ended', async () => {
    const run = deadRunId();
    const lease = await holdLease(postgresUrl(), run);
    try {
      const name = await createDatabaseOf(run);
      await query(
        'select pg_terminate_backend(pid) from pg_stat_activity where application_name = $1',
        [`factorydeck_test_run_${run}`],
      );
      await sweepStaleDatabases(postgresUrl(), {
        confirmMs: 1500,
        among: (database) => database === name,
      });
      expect(await exists(name)).toBe(true);
    } finally {
      await lease.release();
    }
  });

  it('keeps the database of a run whose process is running, without a lease', async () => {
    const name = await createDatabaseOf(newRunId());
    expect(await sweep(name)).toEqual({ dropped: [], remaining: 0 });
    expect(await exists(name)).toBe(true);
  });

  it('keeps a database a session is connected to', async () => {
    const run = deadRunId();
    const lease = await holdLease(postgresUrl(), run);
    let session: pg.Client | undefined;
    try {
      const name = await createDatabaseOf(run);
      session = await connectTo(name);
      await lease.release();
      await sweep(name);
      expect(await exists(name)).toBe(true);
    } finally {
      await session?.end();
      await lease.release();
    }
  });

  it('drops no more than its limit', async () => {
    const run = deadRunId();
    const lease = await holdLease(postgresUrl(), run);
    const names: string[] = [];
    try {
      names.push(await createDatabaseOf(run), await createDatabaseOf(run));
    } finally {
      await lease.release();
    }
    const result = await sweepStaleDatabases(postgresUrl(), {
      confirmMs: 0,
      limit: 1,
      among: (name) => names.includes(name),
    });
    expect(result.dropped.length).toBeLessThanOrEqual(1);
  });

  it('drops what a run still has once it is done, and nothing else', async () => {
    const [run, other] = [deadRunId(), deadRunId()];
    const leases = [
      await holdLease(postgresUrl(), run),
      await holdLease(postgresUrl(), other),
    ];
    let session: pg.Client | undefined;
    try {
      const own = await createDatabaseOf(run);
      const kept = await createDatabaseOf(other);
      session = await connectTo(own);
      expect(await dropRunDatabases(postgresUrl(), run)).toEqual([own]);
      expect(await exists(own)).toBe(false);
      expect(await exists(kept)).toBe(true);
    } finally {
      await session?.end().catch(() => undefined);
      await Promise.all(leases.map((lease) => lease.release()));
    }
  });
});
