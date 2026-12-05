import pg from 'pg';

const TERMINATE_WAIT_MS = 5_000;
const TERMINATE_POLL_MS = 20;
const RESET_LOCK_TIMEOUT = '5s';

const ASSERT_EMPTY_PUBLIC_TABLES = `
  do $$
  declare found_table text; has_rows boolean;
  begin
    for found_table in select format('%I', tablename) from pg_tables where schemaname = 'public' loop
      execute format('select exists(select 1 from public.%s)', found_table) into has_rows;
      if has_rows then raise exception 'table % holds rows', found_table; end if;
    end loop;
  end $$`;

const TRUNCATE_PUBLIC_TABLES = `
  do $$
  declare tables text;
  begin
    select string_agg(format('public.%I', tablename), ', ') into tables from pg_tables where schemaname = 'public';
    if tables is not null then
      execute 'truncate table ' || tables || ' restart identity cascade';
    end if;
  end $$`;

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

async function endOtherConnections(
  server: string,
  name: string,
): Promise<void> {
  await withClient(server, async (admin) => {
    const { rows } = await admin.query<{ ended: boolean }>(
      'select pg_terminate_backend(pid) as ended from pg_stat_activity where datname = $1 and pid <> pg_backend_pid()',
      [name],
    );
    if (rows.some((row) => !row.ended)) {
      throw new Error(`A connection to ${name} did not end`);
    }
    const deadline = Date.now() + TERMINATE_WAIT_MS;
    for (;;) {
      const left = await admin.query(
        'select 1 from pg_stat_activity where datname = $1 and pid <> pg_backend_pid()',
        [name],
      );
      if (left.rowCount === 0) return;
      if (Date.now() > deadline) {
        throw new Error(`A connection to ${name} is still open`);
      }
      await new Promise((resolve) => setTimeout(resolve, TERMINATE_POLL_MS));
    }
  });
}

export async function emptyDatabase(
  server: string,
  url: string,
  name: string,
): Promise<void> {
  await endOtherConnections(server, name);
  await withClient(url, async (client) => {
    await client.query(`set lock_timeout = '${RESET_LOCK_TIMEOUT}'`);
    await client.query(TRUNCATE_PUBLIC_TABLES);
  });
}

export function assertNoRows(url: string): Promise<void> {
  return withClient(url, async (client) => {
    await client.query(ASSERT_EMPTY_PUBLIC_TABLES);
  });
}
