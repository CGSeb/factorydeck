import { randomUUID } from 'node:crypto';
import pg from 'pg';
import { CONNECTION_TIMEOUT_MS } from '../db/client.ts';

/**
 * Ownership of the scratch databases of test runs.
 * A run holds a lease for as long as it lives: a connection whose `application_name` carries the run id, which every session on the server can see, whatever database it is connected to.
 * PostgreSQL ends it when the process dies, however it dies.
 * A run id also starts with the id of that process. A database is left over only when its run has no lease and no such process runs on this machine:
 * the lease covers runs of other machines sharing the server, and the process covers a run that cannot get its lease back, from a busy or recovering server.
 */

const LEASE_PREFIX = 'factorydeck_test_run_';

/** Only these names are ever dropped: a database without a run id may belong to a run that holds no lease. */
const RUN_DATABASE =
  /^factorydeck_(?:test|building)_([0-9a-f]{12})_[0-9a-f]{20}$/;

const RECONNECT_MS = 250;

/** How long a run must stay without a lease before its databases are dropped: far longer than a lease takes to come back after the server ends every connection. */
export const CONFIRM_MS = 3000;

/** Each drop forces a checkpoint, so a run only clears this many before its tests start. */
export const SWEEP_LIMIT = 20;

function randomHex(length: number): string {
  return randomUUID().replaceAll('-', '').slice(0, length);
}

const PID_DIGITS = 6;

/** A new id for the run of the process `pid`. */
export function newRunId(pid: number = process.pid): string {
  return `${pid.toString(16).padStart(PID_DIGITS, '0')}${randomHex(12 - PID_DIGITS)}`;
}

/** Whether the process of `run` exists on this machine; a reused process id only makes the sweep keep more. */
function processRuns(run: string): boolean {
  try {
    process.kill(Number.parseInt(run.slice(0, PID_DIGITS), 16), 0);
    return true;
  } catch (error) {
    return !(
      error instanceof Error &&
      'code' in error &&
      error.code === 'ESRCH'
    );
  }
}

/** A new name for a scratch database of `run`; without a run, a name no sweep touches. */
export function scratchName(
  kind: 'test' | 'building',
  run: string | undefined,
): string {
  return run === undefined || run === ''
    ? `factorydeck_${kind}_${randomHex(32)}`
    : `factorydeck_${kind}_${run}_${randomHex(20)}`;
}

export function runOf(database: string): string | undefined {
  return RUN_DATABASE.exec(database)?.[1];
}

function client(server: string, applicationName?: string): pg.Client {
  const url = new URL(server);
  if (applicationName !== undefined) {
    url.searchParams.set('application_name', applicationName);
  }
  return new pg.Client({
    connectionString: url.toString(),
    connectionTimeoutMillis: CONNECTION_TIMEOUT_MS,
  });
}

/** Holds the lease of `run` until `release`, taking it again whenever the server ends the connection. */
export async function holdLease(
  server: string,
  run: string,
): Promise<{ release: () => Promise<void> }> {
  let released = false;
  let current: pg.Client | undefined;
  let retry: NodeJS.Timeout | undefined;
  const connect = async () => {
    const lease = client(server, `${LEASE_PREFIX}${run}`);
    lease.on('error', () => undefined);
    await lease.connect();
    if (released) {
      await lease.end();
      return;
    }
    current = lease;
    lease.once('end', reconnect);
  };
  const reconnect = () => {
    if (released) return;
    retry = setTimeout(() => {
      connect().catch(reconnect);
    }, RECONNECT_MS);
    retry.unref();
  };
  await connect();
  return {
    release: async () => {
      released = true;
      clearTimeout(retry);
      await current?.end();
    },
  };
}

async function runDatabases(admin: pg.Client): Promise<string[]> {
  const { rows } = await admin.query<{ datname: string }>(
    'select datname from pg_database where not datistemplate order by datname',
  );
  return rows
    .map((row) => row.datname)
    .filter((name) => runOf(name) !== undefined);
}

/** The names among `databases` whose run is neither leased nor running here, and that no session is connected to. */
async function unowned(
  admin: pg.Client,
  databases: string[],
): Promise<string[]> {
  const { rows } = await admin.query<{
    application_name: string | null;
    datname: string | null;
  }>('select application_name, datname from pg_stat_activity');
  const leases = new Set(rows.map((row) => row.application_name));
  const connected = new Set(rows.map((row) => row.datname));
  return databases.filter((name) => {
    const run = runOf(name);
    return (
      run !== undefined &&
      !leases.has(`${LEASE_PREFIX}${run}`) &&
      !processRuns(run) &&
      !connected.has(name)
    );
  });
}

async function dropUnused(admin: pg.Client, name: string): Promise<boolean> {
  try {
    // Never `with (force)`: PostgreSQL then refuses to drop a database someone has connected to since the check.
    await admin.query(`drop database if exists ${name}`);
    return true;
  } catch (error) {
    if (error instanceof pg.DatabaseError) return false;
    throw error;
  }
}

export interface SweepOptions {
  limit?: number;
  confirmMs?: number;
  /** Narrows the sweep to some databases; every run database by default. */
  among?: (database: string) => boolean;
}

/** Drops up to `limit` databases left over by runs that ended without dropping them. */
export async function sweepStaleDatabases(
  server: string,
  {
    limit = SWEEP_LIMIT,
    confirmMs = CONFIRM_MS,
    among = () => true,
  }: SweepOptions = {},
): Promise<{ dropped: string[]; remaining: number }> {
  const admin = client(server);
  await admin.connect();
  try {
    // The databases are listed before the leases: a run takes its lease before it creates any, so one listed here whose run is alive has a visible lease.
    const listed = (await runDatabases(admin)).filter(among);
    const candidates = await unowned(admin, listed);
    if (candidates.length === 0) return { dropped: [], remaining: 0 };
    // A live run loses its lease for a moment when the server ends every connection, as crash recovery does.
    // real-time-ok: a live run loses its lease for a moment; only elapsed time shows it came back
    await new Promise((resolve) => setTimeout(resolve, confirmMs));
    const stale = await unowned(admin, candidates);
    const dropped: string[] = [];
    for (const name of stale.slice(0, limit)) {
      if (await dropUnused(admin, name)) dropped.push(name);
    }
    return { dropped, remaining: stale.length - dropped.length };
  } finally {
    await admin.end();
  }
}

/** Drops every database `run` still has; call it only once none of its tests is running. */
export async function dropRunDatabases(
  server: string,
  run: string,
): Promise<string[]> {
  const admin = client(server);
  await admin.connect();
  try {
    const own = (await runDatabases(admin)).filter(
      (name) => runOf(name) === run,
    );
    for (const name of own) {
      await admin.query(`drop database if exists ${name} with (force)`);
    }
    return own;
  } finally {
    await admin.end();
  }
}
