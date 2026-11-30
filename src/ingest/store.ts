import type { PgAsyncTransaction, PgQueryResultHKT } from 'drizzle-orm/pg-core';

export type Transaction = PgAsyncTransaction<PgQueryResultHKT>;

const INSERT_CHUNK = 500;

export async function insertChunks<T>(
  rows: T[],
  insert: (chunk: T[]) => Promise<unknown[]>,
): Promise<number> {
  let inserted = 0;
  for (let index = 0; index < rows.length; index += INSERT_CHUNK) {
    inserted += (await insert(rows.slice(index, index + INSERT_CHUNK))).length;
  }
  return inserted;
}
