import { homedir } from 'node:os';
import { eq, inArray, sql } from 'drizzle-orm';
import type { Database } from '../db/client.ts';
import { friction, frictionDetail } from '../db/schema.ts';
import { text } from '../features/values.ts';
import { select } from '../overview/query.ts';
import type { WorkflowConfig } from '../roles/config.ts';
import { type FrictionQuery, loadWindow } from './load.ts';
import { type LogLocation, locationOf, readLogTexts } from './log-files.ts';
import { fullOutput } from './log-texts.ts';
import {
  excerptOf,
  isShellTool,
  storedExcerpt,
  storedOutput,
} from './occurrence-excerpts.ts';
import {
  type FrictionOccurrence,
  type FullOutput,
  type LogTexts,
  MAX_OCCURRENCES,
  type OccurrenceDetails,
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

function storedOrder(row: LoadedRow): number {
  return Number(row.source['id'] ?? 0);
}

export function latestOccurrences(rows: readonly LoadedRow[]): LoadedRow[] {
  return [...rows]
    .sort(
      (left, right) =>
        Date.parse(right.at) - Date.parse(left.at) ||
        storedOrder(right) - storedOrder(left),
    )
    .slice(0, MAX_OCCURRENCES);
}

interface Located extends LogLocation {
  row: LoadedRow;
}

function locate(row: LoadedRow, index: number): Located {
  return { row, ...locationOf(row.source, String(index)) };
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
  located: readonly LogLocation[],
): Promise<Map<string, StoredTexts>> {
  const ids = [...new Set(located.map((item) => item.id))].filter(
    (id) => id > 0,
  );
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
  const byId = new Map(rows.map((row) => [row.id, storedTextsOf(row)]));
  const stored = new Map<string, StoredTexts>();
  for (const item of located) {
    const texts = byId.get(item.id);
    if (texts !== undefined) stored.set(item.target.key, texts);
  }
  return stored;
}

export interface LoadedTexts {
  stored: Map<string, StoredTexts>;
  found: Map<string, LogTexts | null>;
}

export async function loadTexts(
  db: Database,
  located: readonly LogLocation[],
  home: string,
): Promise<LoadedTexts> {
  const stored = await readStoredTexts(db, located);
  const found = await readLogTexts(
    located.filter((item) => !stored.has(item.target.key)),
    home,
  );
  return { stored, found };
}

export async function sentFileKeys(
  db: Database,
  paths: readonly string[],
): Promise<Set<string>> {
  const keys = [...new Set(paths)].filter((path) => path !== '');
  if (keys.length === 0) return new Set();
  const rows = await select(
    db,
    sql`select file_key from ingest_file where file_key in (${sql.join(
      keys.map((key) => sql`${key}`),
      sql`, `,
    )})`,
  );
  return new Set(rows.map((row) => text(row['file_key'])));
}

export async function detailsOf(
  db: Database,
  located: readonly LogLocation[],
  found: ReadonlyMap<string, LogTexts | null>,
  stored: ReadonlyMap<string, StoredTexts> = new Map(),
): Promise<Map<string, OccurrenceDetails>> {
  const read = (item: LogLocation): boolean =>
    stored.has(item.target.key) ||
    (found.get(item.target.key) ?? null) !== null;
  const sent = await sentFileKeys(
    db,
    located.filter((item) => !read(item)).map((item) => item.path),
  );
  return new Map(
    located.map((item): [string, OccurrenceDetails] => {
      if (stored.has(item.target.key)) return [item.target.key, 'stored'];
      if (read(item)) return [item.target.key, 'local'];
      return [item.target.key, sent.has(item.path) ? 'remote' : 'gone'];
    }),
  );
}

export async function frictionOccurrences(
  db: Database,
  query: OccurrenceQuery,
  config: WorkflowConfig,
  home: string = homedir(),
): Promise<FrictionOccurrence[]> {
  const loaded = await loadWindow(db, query, config);
  const rows = roleFrictionsOf(loaded, query.role).filter(inPeriodOf(loaded));
  const located = latestOccurrences(rowFrictions(rows, query)).map(locate);
  const { stored, found } = await loadTexts(db, located, home);
  const details = await detailsOf(db, located, found, stored);
  return located.map(({ row, agent, target }) => {
    const kept = stored.get(target.key);
    const texts = found.get(target.key) ?? null;
    const excerpt =
      kept === undefined
        ? texts === null
          ? null
          : excerptOf(texts, isShellTool(agent, row.tool))
        : storedExcerpt(kept);
    return {
      id: Number(row.source['id']),
      at: row.at,
      role: row.thread.role,
      project: row.thread.project,
      workItem: row.thread.workItem,
      sessionId: row.sessionId,
      sessionTitle: row.sessionTitle,
      exitCode: row.exitCode,
      hasMore: excerpt?.hasMore ?? false,
      details: details.get(target.key) ?? 'gone',
      texts: excerpt?.texts ?? null,
    };
  });
}

const OUTPUT_KEY = 'output';

export async function frictionOutput(
  db: Database,
  id: number,
  home: string = homedir(),
): Promise<FullOutput | undefined> {
  const [source] = await select(
    db,
    sql`select id, kind, agent, source_path, record_uuid, position from friction
      where id = ${id} and kind in (${sql.join(
        FRICTION_KINDS.map((kind) => sql`${kind}`),
        sql`, `,
      )})`,
  );
  if (source === undefined) return undefined;
  const location = locationOf(source, OUTPUT_KEY);
  const { stored, found } = await loadTexts(db, [location], home);
  const kept = stored.get(OUTPUT_KEY);
  if (kept !== undefined) return { gone: false, text: storedOutput(kept) };
  const texts = found.get(OUTPUT_KEY) ?? null;
  if (texts === null) {
    const details = await detailsOf(db, [location], found);
    return details.get(OUTPUT_KEY) === 'remote'
      ? { gone: true, remote: true }
      : { gone: true };
  }
  return {
    gone: false,
    text: fullOutput(
      texts.kind === 'tool-error' ? texts.output : texts.message,
    ),
  };
}
