import { type AnyColumn, type SQL, sql } from 'drizzle-orm';

export function isNumberReference(column: AnyColumn): SQL {
  return sql`${column} ~ '^[1-9][0-9]*$'`;
}
