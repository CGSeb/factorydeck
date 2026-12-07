import { workItemNumber } from '../issues/reference.ts';
import { eq, inArray, sql } from 'drizzle-orm';
import type { Database } from '../db/client.ts';
import { friction, frictionDetail } from '../db/schema.ts';
import { select } from '../overview/query.ts';
import type { WorkflowConfig } from '../roles/config.ts';
import { type FrictionQuery, loadWindow } from './load.ts';
import { storedExcerpt, storedOutput } from './occurrence-excerpts.ts';
import {
  type FrictionOccurrence,
  type FullOutput,
  MAX_OCCURRENCES,
  type OccurrenceRow,
  type StoredTexts,
} from './occurrence-types.ts';
import { inPeriodOf, roleFrictionsOf, tableSources } from './selection.ts';
import type { LoadedRow } from './threads.ts';
import { FRICTION_KINDS, REPEATED_FAILURES, categoryOf } from './types.ts';

export interface OccurrenceQuery extends FrictionQuery {
  row: OccurrenceRow;
}

function rowFrictions(
  rows: readonly LoadedRow[],
  query: OccurrenceQuery,
): LoadedRow[] {
  const { errors, failed, blocks } = tableSources(rows, query.kind);
  const { row } = query;
  switch (row.table) {
    case 'category':
      return errors.filter(
        (item) => categoryOf(item.category) === row.category,
      );
    case 'tool':
      return errors.filter((item) => (item.tool ?? '') === row.tool);
    case 'command':
      return failed.filter((item) => item.program === row.program);
    case 'hook':
      return blocks.filter((item) => (item.hookCommand ?? '') === row.command);
    case 'repeated': {
      const thread = failed.filter(
        (item) =>
          item.sessionId === row.sessionId &&
          item.subAgentId === row.subAgentId &&
          item.commandHash === row.commandHash,
      );
      return thread.length >= REPEATED_FAILURES ? thread : [];
    }
  }
}

export function frictionIdOf(row: LoadedRow): number {
  return Number(row.source['id'] ?? 0);
}

export function latestOccurrences(rows: readonly LoadedRow[]): LoadedRow[] {
  return [...rows]
    .sort(
      (left, right) =>
        Date.parse(right.at) - Date.parse(left.at) ||
        frictionIdOf(right) - frictionIdOf(left),
    )
    .slice(0, MAX_OCCURRENCES);
}

interface StoredRow {
  kind: string;
  shell: boolean | null;
  input: string | null;
  output: string;
  outputHead: string | null;
}

function storedTextsOf(row: StoredRow): StoredTexts {
  if (row.kind === 'stop-blocked') {
    return {
      kind: 'stop-blocked',
      message: row.output,
      messageHead: row.outputHead,
    };
  }
  return {
    kind: 'tool-error',
    shell: row.shell ?? false,
    input: row.input ?? '',
    output: row.output,
    outputHead: row.outputHead,
  };
}

export async function readStoredTexts(
  db: Database,
  frictionIds: readonly number[],
): Promise<Map<number, StoredTexts>> {
  const ids = [...new Set(frictionIds)];
  if (ids.length === 0) return new Map();
  const rows = await db
    .select({
      id: frictionDetail.frictionId,
      kind: friction.kind,
      shell: frictionDetail.shell,
      input: frictionDetail.input,
      output: frictionDetail.output,
      outputHead: frictionDetail.outputHead,
    })
    .from(frictionDetail)
    .innerJoin(friction, eq(friction.id, frictionDetail.frictionId))
    .where(inArray(frictionDetail.frictionId, ids));
  return new Map(rows.map((row) => [row.id, storedTextsOf(row)]));
}

export async function frictionOccurrences(
  db: Database,
  query: OccurrenceQuery,
  config: WorkflowConfig,
): Promise<FrictionOccurrence[]> {
  const loaded = await loadWindow(db, query, config);
  const rows = roleFrictionsOf(loaded, query.role).filter(inPeriodOf(loaded));
  const latest = latestOccurrences(rowFrictions(rows, query));
  const stored = await readStoredTexts(db, latest.map(frictionIdOf));
  return latest.map((row) => {
    const kept = stored.get(frictionIdOf(row));
    const excerpt = kept === undefined ? null : storedExcerpt(kept);
    return {
      id: frictionIdOf(row),
      at: row.at,
      role: row.thread.role,
      project: row.thread.project,
      workItem: workItemNumber(row.thread.workItem),
      workItemReference: row.thread.workItem,
      sessionId: row.sessionId,
      sessionTitle: row.sessionTitle,
      exitCode: row.exitCode,
      hasMore: excerpt?.hasMore ?? false,
      details: excerpt === null ? 'none' : 'stored',
      texts: excerpt?.texts ?? null,
    };
  });
}

export async function frictionOutput(
  db: Database,
  id: number,
): Promise<FullOutput | undefined> {
  const [source] = await select(
    db,
    sql`select id from friction
      where id = ${id} and kind in (${sql.join(
        FRICTION_KINDS.map((kind) => sql`${kind}`),
        sql`, `,
      )})`,
  );
  if (source === undefined) return undefined;
  const kept = (await readStoredTexts(db, [id])).get(id);
  return kept === undefined
    ? { gone: true }
    : { gone: false, text: storedOutput(kept) };
}
