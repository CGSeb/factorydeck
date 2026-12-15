import { Param, sql } from 'drizzle-orm';
import type { Database } from '../db/client.ts';
import { select } from './query.ts';

type Row = Record<string, unknown>;

function keyOf(session: unknown, subAgent: unknown): string {
  return `${String(session)}\n${String(subAgent)}`;
}

/**
 * Gives each sub-agent row with no `agent_first_at` the time of that sub-agent's first API call.
 * Looking up only the sub-agents of these rows keeps the query from aggregating the whole `api_call` table.
 */
export async function withFirstCalls(
  db: Database,
  rows: Row[],
  known: (row: Row) => boolean = () => true,
): Promise<Row[]> {
  const missing = rows.filter(
    (row) =>
      row['agent_first_at'] === null && row['sub_agent'] !== '' && known(row),
  );
  if (missing.length === 0) return rows;
  const pairs = new Map<string, [string, string]>();
  for (const row of missing) {
    const session = String(row['session_id']);
    const subAgent = String(row['sub_agent']);
    pairs.set(keyOf(session, subAgent), [session, subAgent]);
  }
  const values = [...pairs.values()];
  const found = await select(
    db,
    sql`select a.session_id, a.sub_agent_id, min(a.at) as first_call_at
      from api_call a
      join unnest(${new Param(values.map(([session]) => session))}::text[],
        ${new Param(values.map(([, subAgent]) => subAgent))}::text[]) p(session_id, sub_agent_id)
        on a.session_id = p.session_id and a.sub_agent_id = p.sub_agent_id
      group by a.session_id, a.sub_agent_id`,
  );
  const firstAt = new Map(
    found.map((row) => [
      keyOf(row['session_id'], row['sub_agent_id']),
      row['first_call_at'] ?? null,
    ]),
  );
  for (const row of missing) {
    row['agent_first_at'] =
      firstAt.get(keyOf(row['session_id'], row['sub_agent'])) ?? null;
  }
  return rows;
}
