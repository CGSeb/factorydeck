import { cp, mkdtemp, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createDatabase } from '../db/client.ts';
import { createScratchDatabase } from '../test/postgres.ts';

const MIGRATIONS = join(import.meta.dirname, '..', '..', 'drizzle');
const FIRST_ISSUE_REFS = 'issue-refs-add';
const SHOP = 'github.com/example-org/shop';
const AT = '2026-03-10T09:00:00Z';

const VIEW_COLUMNS =
  'project, number, title, state, labels, url, created_at, closed_at, updated_at, reopened, state_events, needs_spec';

let url: string;
let drop: () => Promise<void>;
let folder: string;

async function migrationsBeforeIssueRefs(): Promise<string> {
  const copy = await mkdtemp(join(tmpdir(), 'factorydeck-migrations-'));
  for (const entry of await readdir(MIGRATIONS)) {
    if (entry.endsWith(FIRST_ISSUE_REFS)) break;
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

async function refused(text: string): Promise<string> {
  try {
    await query(text);
  } catch (error) {
    return (error as { constraint?: string }).constraint ?? String(error);
  }
  return 'accepted';
}

async function seed25(): Promise<void> {
  await query(`
    insert into project (name, slug, remote, created_at)
      values ('Shop', 'shop', '${SHOP}', now());
    insert into git_host_issue (remote, number, title, state, labels, url, created_at, closed_at, updated_at, blocked_by)
      values
        ('${SHOP}', 3, 'Search', 'closed', '[]', 'https://git.example/3', '${AT}', '${AT}', '${AT}', '[]'),
        ('${SHOP}', 12, 'Cart', 'open', '[{"name":"spec","color":null}]', 'https://git.example/12', '${AT}', null, '${AT}', '[15, 3, 99999999999]'),
        ('${SHOP}', 15, 'Checkout', 'open', '[]', 'https://git.example/15', '${AT}', null, '${AT}', '[]');
    insert into git_host_request (remote, number, title, state, draft, head_branch, url, created_at, merged_at, closed_at, updated_at, closes, checks)
      values
        ('${SHOP}', 40, 'Search', 'merged', false, 'feat/3', 'https://git.example/pull/40', '${AT}', '${AT}', null, '${AT}', '[3]', 'passing'),
        ('${SHOP}', 41, 'Both', 'open', false, 'feat/12', 'https://git.example/pull/41', '${AT}', null, null, '${AT}', '[15, 99999999999, 12, 100000000000000000000000000000]', 'pending'),
        ('${SHOP}', 42, 'Nothing', 'open', true, 'chore/x', 'https://git.example/pull/42', '${AT}', null, null, '${AT}', '[]', 'none');
    insert into job (project_id, issue_number, agent, state, created_at, queued_at, finished_at)
      select id, jobs.n, 'claude-code', jobs.s, now(), '${AT}', jobs.f
      from project, (values
        (12, 'queued', null::timestamptz),
        (15, 'running', null::timestamptz),
        (3, 'succeeded', '${AT}'::timestamptz),
        (12, 'failed', '${AT}'::timestamptz)
      ) as jobs (n, s, f);
    insert into friction_report (project, reported_at, period, filters, groups)
      values
        ('shop', '${AT}', '7d', '{"kind":null,"role":null,"session":null,"issue":12}', '[]'),
        ('shop', '${AT}', '30d', '{"kind":"tool","role":null,"session":null,"issue":null}', '[{"key":"a","frictions":2}]');
  `);
}

beforeAll(async () => {
  ({ url, drop } = await createScratchDatabase({ migrate: false }));
  folder = await migrationsBeforeIssueRefs();
  await migrated(folder);
  await seed25();
});

afterAll(async () => {
  await rm(folder, { recursive: true, force: true });
  await drop();
});

describe('the issue references migration', () => {
  it('keeps every job, issue, link and report, written as references', async () => {
    const viewBefore = await query(
      `select ${VIEW_COLUMNS} from project_issue order by number`,
    );
    const requestsBefore = await query(
      `select number, title, state from git_host_request order by number`,
    );
    await migrated(MIGRATIONS);
    expect(
      await query(`select ${VIEW_COLUMNS} from project_issue order by number`),
    ).toEqual(viewBefore);
    expect(
      await query(
        `select number, title, state from git_host_request order by number`,
      ),
    ).toEqual(requestsBefore);
    expect(
      await query(
        `select ref, number, blocked_by from git_host_issue order by number`,
      ),
    ).toEqual([
      { ref: '3', number: 3, blocked_by: [] },
      { ref: '12', number: 12, blocked_by: ['15', '3'] },
      { ref: '15', number: 15, blocked_by: [] },
    ]);
    expect(
      await query(`select ref from project_issue order by number`),
    ).toEqual([{ ref: '3' }, { ref: '12' }, { ref: '15' }]);
    expect(
      await query(
        `select number, closes from git_host_request order by number`,
      ),
    ).toEqual([
      { number: 40, closes: ['3'] },
      { number: 41, closes: ['15', '12'] },
      { number: 42, closes: [] },
    ]);
    expect(await query(`select issue_ref, state from job order by id`)).toEqual(
      [
        { issue_ref: '12', state: 'queued' },
        { issue_ref: '15', state: 'running' },
        { issue_ref: '3', state: 'succeeded' },
        { issue_ref: '12', state: 'failed' },
      ],
    );
    expect(
      await query(`select filters, groups from friction_report order by id`),
    ).toEqual([
      {
        filters: { kind: null, role: null, session: null, issue: '12' },
        groups: [],
      },
      {
        filters: { kind: 'tool', role: null, session: null, issue: null },
        groups: [{ key: 'a', frictions: 2 }],
      },
    ]);
    expect(
      await query(
        `select column_name from information_schema.columns where table_name = 'job' and column_name like 'issue%' order by 1`,
      ),
    ).toEqual([{ column_name: 'issue_ref' }]);
    expect(
      await query(
        `select a.attname as column from pg_index i join pg_attribute a on a.attrelid = i.indrelid and a.attnum = any(i.indkey) where i.indrelid = 'git_host_issue'::regclass and i.indisprimary order by 1`,
      ),
    ).toEqual([{ column: 'ref' }, { column: 'remote' }]);
  });

  it('accepts a reference in a job only in one of its two forms', async () => {
    const job = (ref: string): string =>
      `insert into job (project_id, issue_ref, agent, state, created_at, queued_at, finished_at) select id, '${ref}', 'claude-code', 'succeeded', now(), now(), now() from project`;
    for (const ref of ['1', '2147483647', 'ENG-123', 'A-1']) {
      expect(await refused(job(ref))).toBe('accepted');
    }
    for (const ref of [
      '0',
      '012',
      '#12',
      '2147483648',
      '99999999999',
      'eng-123',
      'ENG-0',
      '',
    ]) {
      expect(await refused(job(ref))).toBe('job_issue_ref_check');
    }
  });

  it('allows one open job per issue reference', async () => {
    expect(
      await refused(
        `insert into job (project_id, issue_ref, agent, state, created_at, queued_at) select id, '12', 'claude-code', 'queued', now(), now() from project`,
      ),
    ).toBe('job_open_issue_unique');
  });

  it('accepts a collected issue only when its number matches its reference', async () => {
    const issue = (ref: string, number: string): string =>
      `insert into git_host_issue (remote, ref, number, title, state, labels, url, created_at, updated_at) values ('${SHOP}', '${ref}', ${number}, 'T', 'open', '[]', 'https://git.example/x', now(), now())`;
    expect(await refused(issue('20', '20'))).toBe('accepted');
    expect(await refused(issue('ENG-7', 'null'))).toBe('accepted');
    expect(await refused(issue('21', '22'))).toBe('git_host_issue_ref_check');
    expect(await refused(issue('23', 'null'))).toBe('git_host_issue_ref_check');
    expect(await refused(issue('ENG-8', '8'))).toBe('git_host_issue_ref_check');
    expect(await refused(issue('eng-9', 'null'))).toBe(
      'git_host_issue_ref_check',
    );
    expect(await refused(issue('024', '24'))).toBe('git_host_issue_ref_check');
  });
});
