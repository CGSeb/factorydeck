import { cp, mkdtemp, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createDatabase } from '../db/client.ts';
import { createScratchDatabase } from '../test/postgres.ts';

const MIGRATIONS = join(import.meta.dirname, '..', '..', 'drizzle');
const JOB_KINDS = 'job-kinds-and-automation';

let url: string;
let drop: () => Promise<void>;
let folder: string;

async function migrationsBeforeJobKinds(): Promise<string> {
  const copy = await mkdtemp(join(tmpdir(), 'factorydeck-migrations-'));
  for (const entry of await readdir(MIGRATIONS)) {
    if (entry.endsWith(JOB_KINDS)) break;
    await cp(join(MIGRATIONS, entry), join(copy, entry), { recursive: true });
  }
  return copy;
}

async function migrated(migrationsFolder: string): Promise<void> {
  const { db, close } = createDatabase(url);
  try {
    await migrate(db, { migrationsFolder });
  } finally {
    await close();
  }
}

async function query<T>(text: string): Promise<T[]> {
  const client = new pg.Client({ connectionString: url });
  await client.connect();
  try {
    return (await client.query(text)).rows as T[];
  } finally {
    await client.end();
  }
}

beforeAll(async () => {
  ({ url, drop } = await createScratchDatabase({ migrate: false }));
  folder = await migrationsBeforeJobKinds();
});

afterAll(async () => {
  await rm(folder, { recursive: true, force: true });
  await drop();
});

describe('the job kinds and automation migration', () => {
  it('makes existing jobs builds with no runner labels, not automatic, and leaves projects without automation', async () => {
    await migrated(folder);
    await query(`
      insert into project (name, slug, remote, created_at)
        values ('Shop', 'shop', 'github.com/example-org/shop', now());
      insert into git_host_project (remote) values ('github.com/example-org/shop');
      insert into job (project_id, issue_number, agent, state, created_at, queued_at)
        select id, 7, 'claude-code', 'succeeded', now(), now() from project;
    `);
    await migrated(MIGRATIONS);
    expect(
      await query(
        'select kind, comment_url, pull_request, runs_on, auto from job',
      ),
    ).toEqual([
      {
        kind: 'build',
        comment_url: null,
        pull_request: null,
        runs_on: [],
        auto: false,
      },
    ]);
    expect(
      await query(
        'select auto_build, auto_fix, auto_milestone, max_running, runner_labels from project',
      ),
    ).toEqual([
      {
        auto_build: false,
        auto_fix: false,
        auto_milestone: null,
        max_running: null,
        runner_labels: [],
      },
    ]);
    expect(
      await query(
        'select parallel_workers, merge_method, ready_read from git_host_project',
      ),
    ).toEqual([
      { parallel_workers: null, merge_method: null, ready_read: false },
    ]);
  });
});
