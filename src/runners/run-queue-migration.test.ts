import { cp, mkdtemp, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createDatabase } from '../db/client.ts';
import { createScratchDatabase } from '../test/postgres.ts';

const MIGRATIONS = join(import.meta.dirname, '..', '..', 'drizzle');
const RUN_QUEUE = 'run-queue-session-failure';

let url: string;
let drop: () => Promise<void>;
let folder: string;

async function migrationsBeforeRunQueue(): Promise<string> {
  const copy = await mkdtemp(join(tmpdir(), 'factorydeck-migrations-'));
  for (const entry of await readdir(MIGRATIONS)) {
    if (entry.endsWith(RUN_QUEUE)) break;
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
  folder = await migrationsBeforeRunQueue();
});

afterAll(async () => {
  await rm(folder, { recursive: true, force: true });
  await drop();
});

describe('the run queue time, session and failure migration', () => {
  it('gives the latest run of a job its queue time when it started at or after it, and its failure when the job failed', async () => {
    await migrated(folder);
    await query(`
      insert into project (name, slug, remote, created_at)
        values ('Shop', 'shop', 'github.com/example-org/shop', now());
      insert into job (project_id, issue_number, agent, state, failure, created_at, queued_at)
        select id, n, 'claude-code', s, f, now(), '2026-03-01T10:00:00Z'
        from project, (values
          (1, 'failed', 'Tests failed'),
          (2, 'succeeded', null),
          (3, 'cancelled', 'Cancelled by Ada'),
          (4, 'failed', 'Late')
        ) as jobs (n, s, f);
      insert into job_run (job_id, attempt, runner_name, started_at, lease_expires_at, ended_at, outcome)
        select job.id, runs.attempt, 'box', runs.started, now(), now(), 'failed'
        from job, (values
          (1, 1, '2026-03-01T09:00:00Z'::timestamptz),
          (1, 2, '2026-03-01T10:00:00Z'::timestamptz),
          (2, 1, '2026-03-01T11:00:00Z'::timestamptz),
          (3, 1, '2026-03-01T09:30:00Z'::timestamptz),
          (4, 1, '2026-03-01T10:00:01Z'::timestamptz),
          (4, 2, '2026-03-01T10:00:02Z'::timestamptz)
        ) as runs (issue, attempt, started)
        where job.issue_number = runs.issue;
    `);
    await migrated(MIGRATIONS);
    expect(
      await query(
        `select job.issue_ref::integer as issue, job_run.attempt,
           to_char(job_run.queued_at at time zone 'UTC', 'HH24:MI:SS') as queued_at,
           job_run.session_id, job_run.failure
         from job_run join job on job.id = job_run.job_id
         order by 1, 2`,
      ),
    ).toEqual([
      {
        issue: 1,
        attempt: 1,
        queued_at: null,
        session_id: null,
        failure: null,
      },
      {
        issue: 1,
        attempt: 2,
        queued_at: '10:00:00',
        session_id: null,
        failure: 'Tests failed',
      },
      {
        issue: 2,
        attempt: 1,
        queued_at: '10:00:00',
        session_id: null,
        failure: null,
      },
      {
        issue: 3,
        attempt: 1,
        queued_at: null,
        session_id: null,
        failure: null,
      },
      {
        issue: 4,
        attempt: 1,
        queued_at: null,
        session_id: null,
        failure: null,
      },
      {
        issue: 4,
        attempt: 2,
        queued_at: '10:00:00',
        session_id: null,
        failure: 'Late',
      },
    ]);
  });
});
