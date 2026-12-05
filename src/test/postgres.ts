import { createHash } from 'node:crypto';
import { readFile, readdir } from 'node:fs/promises';
import { join } from 'node:path';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import pg from 'pg';
import { inject } from 'vitest';
import {
  CONNECTION_TIMEOUT_MS,
  type Database,
  createDatabase,
} from '../db/client.ts';
import { postgresUrl } from './postgres-url.ts';
import { assertNoRows, emptyDatabase } from './scratch-reset.ts';
import { dropLater, waitForDropSlot } from './scratch-drops.ts';
import {
  type FreeDatabase,
  putFreeDatabase,
  takeFreeDatabase,
} from './scratch-pool.ts';
import { scratchName } from './scratch-runs.ts';

export { postgresUrl };

/** Connections each scratch pool keeps: test files run in parallel, often from several worktrees at once, on one server. */
const SCRATCH_POOL_SIZE = 2;

const MIGRATIONS_FOLDER = join(import.meta.dirname, '..', '..', 'drizzle');

/** Any number: it only has to be the same in every test process, and unused by the application. */
const TEMPLATE_LOCK = 4_317_001;

const LINK_ROOTS = `
create function link_test_root() returns trigger language plpgsql as $$
declare
  remote text := 'test.invalid/' || new.project;
begin
  if new.project <> 'unassigned' then
    insert into project (name, slug, remote, created_at)
      values (coalesce(substring(new.project from '([^/\\\\]+)[/\\\\]*$'), new.project), new.project, remote, now())
      on conflict do nothing;
    insert into root_remote (root, remote) values (new.project, remote)
      on conflict do nothing;
  end if;
  return new;
end $$;
create trigger link_session_root after insert or update of project on session
  for each row execute function link_test_root();
create function link_test_remote() returns trigger language plpgsql as $$
declare
  root text := substring(new.remote from '^test\\.invalid/(.+)$');
begin
  if root is not null then
    insert into project (name, slug, remote, created_at)
      values (coalesce(substring(root from '([^/\\\\]+)[/\\\\]*$'), root), root, new.remote, now())
      on conflict do nothing;
    insert into root_remote (root, remote) values (root, new.remote)
      on conflict do nothing;
  end if;
  return new;
end $$;
create trigger link_git_host_root after insert on git_host_project
  for each row execute function link_test_remote();
`;

export function testRemote(root: string): string {
  return `test.invalid/${root}`;
}

export interface ScratchOptions {
  linkRoots?: boolean;
  migrate?: boolean;
  fresh?: boolean;
}

/** A key of the migrations and test triggers a template holds, so a template is rebuilt only when one of them changes. */
async function templateKey(linkRoots: boolean): Promise<string> {
  const hash = createHash('sha256').update(linkRoots ? LINK_ROOTS : '');
  const files = (
    await readdir(MIGRATIONS_FOLDER, { recursive: true, withFileTypes: true })
  )
    .filter((entry) => entry.isFile())
    .map((entry) => join(entry.parentPath, entry.name))
    .sort();
  for (const file of files) {
    hash.update(file.slice(MIGRATIONS_FOLDER.length));
    hash.update(await readFile(file));
  }
  return hash.digest('hex').slice(0, 16);
}

function databaseUrl(server: string, name: string): string {
  const url = new URL(server);
  url.pathname = `/${name}`;
  return url.toString();
}

async function migrateDatabase(url: string, linkRoots: boolean) {
  const { db, close } = createDatabase(
    url,
    CONNECTION_TIMEOUT_MS,
    SCRATCH_POOL_SIZE,
  );
  try {
    await migrate(db, { migrationsFolder: MIGRATIONS_FOLDER });
  } finally {
    await close();
  }
  if (linkRoots) {
    const client = new pg.Client({ connectionString: url });
    await client.connect();
    try {
      await client.query(LINK_ROOTS);
    } finally {
      await client.end();
    }
  }
}

/**
 * The name of a migrated template database, built once per set of migrations for every test process and worktree on the server.
 * Copying it is much cheaper than replaying every migration, which several test runs at once make wait on the server's write-ahead log.
 */
async function migratedTemplate(
  admin: pg.Client,
  server: string,
  linkRoots: boolean,
): Promise<string> {
  const name = `factorydeck_template_${linkRoots ? 'linked' : 'plain'}_${await templateKey(linkRoots)}`;
  const ready = async () =>
    (
      await admin.query(
        'select 1 from pg_database where datname = $1 and datistemplate',
        [name],
      )
    ).rowCount === 1;
  if (await ready()) return name;
  await admin.query('select pg_advisory_lock($1)', [TEMPLATE_LOCK]);
  try {
    if (await ready()) return name;
    const building = scratchName('building', inject('testRun'));
    await admin.query(`create database ${building}`);
    try {
      await migrateDatabase(databaseUrl(server, building), linkRoots);
      await admin.query(`drop database if exists ${name} with (force)`);
      await admin.query(`alter database ${building} rename to ${name}`);
      await admin.query(`alter database ${name} with is_template true`);
    } catch (error) {
      await admin.query(`drop database if exists ${building} with (force)`);
      throw error;
    }
    return name;
  } finally {
    await admin.query('select pg_advisory_unlock($1)', [TEMPLATE_LOCK]);
  }
}

async function withAdmin(
  server: string,
  action: (admin: pg.Client) => Promise<void>,
): Promise<void> {
  const admin = new pg.Client({ connectionString: server });
  await admin.connect();
  try {
    await action(admin);
  } finally {
    await admin.end();
  }
}

/** Runs `action` once: later calls return the first call's promise. */
function once(action: () => Promise<void>): () => Promise<void> {
  let done: Promise<void> | undefined;
  return () => (done ??= action());
}

/** A new database on the test server, migrated unless `migrate` is false; `drop` drops it in the background, before the test file ends. */
export async function createScratchDatabase({
  linkRoots = true,
  migrate: migrated = true,
}: ScratchOptions = {}): Promise<{
  name: string;
  url: string;
  drop: () => Promise<void>;
}> {
  const server = postgresUrl();
  const name = scratchName('test', inject('testRun'));
  await waitForDropSlot();
  await withAdmin(server, async (admin) => {
    const template = migrated
      ? ` template ${await migratedTemplate(admin, server, linkRoots)}`
      : '';
    await admin.query(`create database ${name}${template}`);
  });
  return {
    name,
    url: databaseUrl(server, name),
    drop: once(async () => {
      dropLater(() =>
        withAdmin(server, async (admin) => {
          await admin.query(`drop database if exists ${name} with (force)`);
        }),
      );
    }),
  };
}

const emptyTemplates = new Map<string, Promise<boolean>>();

function variantOf({ linkRoots = true }: ScratchOptions): string {
  return linkRoots ? 'linked' : 'plain';
}

/** Whether a copy of the template has no row in any `public` table, so emptying a database gives back the same state; known once per variant. */
export function templateIsEmpty(
  variant: string,
  url: string,
): Promise<boolean> {
  let empty = emptyTemplates.get(variant);
  if (empty === undefined) {
    empty = assertNoRows(url).then(
      () => true,
      () => false,
    );
    emptyTemplates.set(variant, empty);
  }
  return empty;
}

async function leaseFreeDatabase(
  variant: string,
): Promise<FreeDatabase | undefined> {
  for (;;) {
    const database = takeFreeDatabase(variant);
    if (database === undefined) return undefined;
    try {
      await emptyDatabase(postgresUrl(), database.url, database.name);
      return database;
    } catch {
      await database.drop();
    }
  }
}

/** A connection to a scratch database: a free one of the test file, emptied, or a new one. `close` disconnects and frees it for the file's next test, or drops it when it is `fresh` or unmigrated; it may be called more than once. */
export async function createTestDatabase(
  options: ScratchOptions = {},
): Promise<{
  db: Database;
  close: () => Promise<void>;
}> {
  const variant = variantOf(options);
  let reusable =
    options.migrate !== false &&
    options.fresh !== true &&
    (await emptyTemplates.get(variant)) !== false;
  let scratch = reusable ? await leaseFreeDatabase(variant) : undefined;
  if (scratch === undefined) {
    scratch = await createScratchDatabase(options);
    if (reusable) reusable = await templateIsEmpty(variant, scratch.url);
  }
  const leased = scratch;
  const { db, close } = createDatabase(
    leased.url,
    CONNECTION_TIMEOUT_MS,
    SCRATCH_POOL_SIZE,
  );
  return {
    db,
    close: once(async () => {
      let closed = false;
      try {
        await close();
        closed = true;
      } finally {
        if (reusable && closed) putFreeDatabase(variant, leased);
        else await leased.drop();
      }
    }),
  };
}
