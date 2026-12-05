import { sql } from 'drizzle-orm';
import pg from 'pg';
import { afterAll, describe, expect, it, vi } from 'vitest';
import { account, project, session } from '../db/schema.ts';
import {
  createScratchDatabase,
  createTestDatabase,
  postgresUrl,
} from './postgres.ts';

vi.setConfig({ testTimeout: 30_000 });

type Created = Awaited<ReturnType<typeof createTestDatabase>>;
type TestDatabase = Created & { name: string };

function currentName(db: Created['db']): Promise<string> {
  return db
    .select({ name: sql<string>`current_database()` })
    .from(sql`(select 1) as one`)
    .then((rows) => rows[0]?.name ?? '');
}

const opened: TestDatabase[] = [];

async function open(
  options?: Parameters<typeof createTestDatabase>[0],
): Promise<TestDatabase> {
  const created = await createTestDatabase(options);
  const database = { ...created, name: await currentName(created.db) };
  opened.push(database);
  return database;
}

afterAll(async () => {
  await Promise.all(opened.map(({ close }) => close()));
});

async function addAccount(db: TestDatabase['db']): Promise<number> {
  const [row] = await db
    .insert(account)
    .values({
      name: 'A',
      email: 'a@example.test',
      passwordHash: 'x',
      role: 'dev',
      createdAt: new Date(),
    })
    .returning({ id: account.id });
  return row?.id ?? 0;
}

it('lets a test database be closed more than once', async () => {
  const { db, close } = await createTestDatabase();
  await db.execute('select 1');
  await Promise.all([close(), close()]);
  await expect(close()).resolves.toBeUndefined();
});

describe('a free scratch database', () => {
  it('is handed out again once the test that used it has closed it', async () => {
    const first = await open();
    const name = first.name;
    await first.close();
    const second = await open();
    expect(second.name).toBe(name);
  });

  it('is never one of two databases open at the same time', async () => {
    const [first, second] = await Promise.all([open(), open()]);
    expect(first.name).not.toBe(second.name);
    await first.close();
    const third = await open();
    expect(third.name).toBe(first.name);
    expect(third.name).not.toBe(second.name);
  });

  it('is empty, with its sequences restarted', async () => {
    const first = await open();
    const id = await addAccount(first.db);
    await first.db.insert(project).values({
      name: 'p',
      slug: 'p',
      remote: 'test.invalid/p',
      createdAt: new Date(),
    });
    await first.close();
    const second = await open();
    expect(second.name).toBe(first.name);
    expect(await second.db.select().from(account)).toEqual([]);
    expect(await second.db.select().from(project)).toEqual([]);
    expect(await addAccount(second.db)).toBe(id);
  });

  it('keeps the linkRoots triggers, and has none when linkRoots is false', async () => {
    const linked = await open();
    await linked.close();
    const again = await open();
    await again.db.insert(session).values({ id: 'linked', project: 'root-a' });
    expect(await again.db.select().from(project)).toHaveLength(1);

    const plain = await open({ linkRoots: false });
    expect(plain.name).not.toBe(again.name);
    await plain.close();
    const plainAgain = await open({ linkRoots: false });
    expect(plainAgain.name).toBe(plain.name);
    expect(await plainAgain.db.select().from(project)).toEqual([]);
  });

  it('is cleared of a connection a previous test left open', async () => {
    const first = await open();
    const name = first.name;
    const url = new URL(postgresUrl());
    url.pathname = `/${name}`;
    const leftover = new pg.Client({ connectionString: url.toString() });
    leftover.on('error', () => undefined);
    await leftover.connect();
    await leftover.query('begin');
    await leftover.query('lock table account in access exclusive mode');
    await first.close();

    const second = await open();
    expect(second.name).toBe(name);
    expect(await second.db.select().from(account)).toEqual([]);
    await expect(leftover.query('select 1')).rejects.toThrow(
      /terminat|connection/i,
    );
    await leftover.end().catch(() => undefined);
  });

  it('is not reused when it fails to empty, and the caller gets a new one', async () => {
    const first = await open();
    const name = first.name;
    const url = new URL(postgresUrl());
    url.pathname = `/${name}`;
    const failing = new pg.Client({ connectionString: url.toString() });
    await failing.connect();
    await failing.query(
      `create function refuse_truncate() returns trigger language plpgsql as $$ begin raise exception 'refused'; end $$`,
    );
    await failing.query(
      'create trigger refuse_account_truncate before truncate on account for each statement execute function refuse_truncate()',
    );
    await failing.end();
    await first.close();

    const second = await open();
    expect(second.name).not.toBe(name);
    expect(await second.db.select().from(account)).toEqual([]);
  });

  it('is a new database each time with fresh: true, and is dropped on close', async () => {
    const first = await open({ fresh: true });
    const name = first.name;
    await first.close();
    const second = await open({ fresh: true });
    expect(second.name).not.toBe(name);
    const third = await open();
    expect(third.name).not.toBe(second.name);
    await second.close();
    const fourth = await open();
    expect(fourth.name).not.toBe(second.name);
  });
});

describe('a database that is not a copy of the migrated template', () => {
  it('is a new database on every call with migrate: false', async () => {
    const first = await createScratchDatabase({ migrate: false });
    const second = await createScratchDatabase({ migrate: false });
    try {
      expect(first.url).not.toBe(second.url);
    } finally {
      await Promise.all([first.drop(), second.drop()]);
    }
    const third = await open({ migrate: false });
    const name = third.name;
    await third.close();
    const fourth = await open({ migrate: false });
    expect(fourth.name).not.toBe(name);
  });
});

describe('a template with rows in a public table', () => {
  it('gives a new database on every call, so no test sees rows a reset would lose', async () => {
    vi.resetModules();
    const fresh = await import('./postgres.ts');
    const seeded = await fresh.createScratchDatabase({ linkRoots: false });
    try {
      await withClient(seeded.url, async (client) => {
        await client.query(
          `insert into project (name, slug, remote, created_at) values ('p', 'p', 'test.invalid/p', now())`,
        );
      });
      expect(await fresh.templateIsEmpty('plain', seeded.url)).toBe(false);
    } finally {
      await seeded.drop();
    }
    const first = await fresh.createTestDatabase({ linkRoots: false });
    const nameOf = (database: typeof first) => currentName(database.db);
    const firstName = await nameOf(first);
    await first.close();
    const second = await fresh.createTestDatabase({ linkRoots: false });
    try {
      expect(await nameOf(second)).not.toBe(firstName);
    } finally {
      await second.close();
      await (await import('./scratch-drops.ts')).settleScratchDrops();
    }
  });
});

async function withClient(
  url: string,
  action: (client: pg.Client) => Promise<void>,
): Promise<void> {
  const client = new pg.Client({ connectionString: url });
  await client.connect();
  try {
    await action(client);
  } finally {
    await client.end();
  }
}
