import { Param, type SQL, type SQLWrapper, sql } from 'drizzle-orm';

export interface IssueKey {
  project: string;
  reference: string;
}

/**
 * `(project, ref) in keys`, with the keys sent as two arrays. A row-value `in` list spanning several
 * projects makes Postgres test every pair on every row; the subquery over arrays is hashed instead.
 */
export function inIssueKeys(
  project: SQLWrapper,
  ref: SQLWrapper,
  keys: readonly IssueKey[],
): SQL {
  const projects = new Param(keys.map((key) => key.project));
  const references = new Param(keys.map((key) => key.reference));
  return sql`(${project}, ${ref}) in (select * from unnest(${projects}::text[], ${references}::text[]))`;
}
