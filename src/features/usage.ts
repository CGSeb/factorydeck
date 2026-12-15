import { Param, type SQL, sql } from 'drizzle-orm';
import type { Database } from '../db/client.ts';
import { withFirstCalls } from '../overview/first-calls.ts';
import { periodStart, select } from '../overview/query.ts';
import { TOKEN_SUMS } from '../overview/usage.ts';
import type { WorkflowConfig } from '../roles/config.ts';
import {
  type SessionMarkers,
  loadMarkers,
  markerSegments,
} from '../roles/markers.ts';
import {
  type Allocation,
  type IssueAccumulator,
  type Row,
  allocate,
  groupOf,
} from './allocate.ts';
import type { FeatureQuery } from './types.ts';
import { issueKey } from './values.ts';

export interface UsageWindow {
  project?: string | undefined;
  startAt: string | null;
  endAt?: string | null;
}

export async function usageRows(
  db: Database,
  query: FeatureQuery,
  markers: SessionMarkers,
): Promise<Row[]> {
  return windowRows(
    db,
    { project: query.project, startAt: await periodStart(db, query) },
    markers,
  );
}

export async function allocationIn(
  db: Database,
  config: WorkflowConfig,
  window: UsageWindow,
): Promise<Allocation> {
  const markers = await loadMarkers(db, config, { project: window.project });
  return allocate(config, await windowRows(db, window, markers), markers);
}

function splitOf(times: readonly number[]): SQL {
  if (times.length === 0) return sql`0`;
  const list = times.map((at) => new Date(at).toISOString());
  return sql`width_bucket(a.at, ${new Param(list)}::timestamptz[])`;
}

export async function windowRows(
  db: Database,
  { project: scope, startAt, endAt = null }: UsageWindow,
  markers: SessionMarkers,
  splits: readonly number[] = [],
): Promise<Row[]> {
  const project = scope ?? null;
  const split = splitOf(splits);
  const rows = await select(
    db,
    sql`select c.session_id, s.project, s.root, s.title, s.agent, s.git_branch as session_branch,
        coalesce(c.sub_agent_id, '') as sub_agent,
        sa.agent_type, sa.description, sa.git_branch as agent_branch,
        sa.first_at as agent_first_at, c.marker, c.model, c.calls, c.first_at, c.last_at,
        c.input, c.cache_write, c.cache_read, c.output, c.split
      from (
        select a.session_id, a.sub_agent_id, marker.idx as marker, a.model,
          count(*) as calls,
          min(a.at) as first_at,
          max(a.at) as last_at,
          ${TOKEN_SUMS},
          ${split} as split
        from api_call a
        ${markerSegments(markers)}
        where (${project}::text is null
            or a.session_id in (select id from project_session where project = ${project}::text))
          and (${startAt}::timestamptz is null or a.at >= ${startAt}::timestamptz)
          and (${endAt}::timestamptz is null or a.at < ${endAt}::timestamptz)
        group by a.session_id, a.sub_agent_id, marker.idx, a.model, split
      ) c
      join project_session s on s.id = c.session_id
      left join sub_agent sa on sa.session_id = c.session_id and sa.id = c.sub_agent_id`,
  );
  return withFirstCalls(db, rows);
}

export interface IssueWindow {
  key: string;
  startAt: number;
  endAt: number | null;
}

/** The number of `times` at or before `at`: the split number of a row at `at`. */
export function reached(times: readonly number[], at: number): number {
  return times.filter((time) => time <= at).length;
}

interface RowIndex {
  bySession: Map<string, Row[]>;
  sessionsOf: Map<string, Set<string>>;
}

/** Allocation shares a session's calls among that session's issues only, so an issue's usage needs only the rows of the sessions that worked on it. */
function indexRows(
  config: WorkflowConfig,
  markers: SessionMarkers,
  rows: readonly Row[],
): RowIndex {
  const bySession = new Map<string, Row[]>();
  const sessionsOf = new Map<string, Set<string>>();
  for (const row of rows) {
    const session = String(row['session_id']);
    const list = bySession.get(session) ?? [];
    list.push(row);
    bySession.set(session, list);
    const { project, workItem } = groupOf(config, markers, row);
    if (workItem === null) continue;
    const key = issueKey(project, workItem);
    const sessions = sessionsOf.get(key) ?? new Set<string>();
    sessions.add(session);
    sessionsOf.set(key, sessions);
  }
  return { bySession, sessionsOf };
}

interface Range {
  from: number;
  to: number;
  keys: string[];
}

function rangesOf(
  bounds: readonly IssueWindow[],
  times: readonly number[],
): Range[] {
  const ranges = new Map<string, Range>();
  for (const window of bounds) {
    const from = reached(times, window.startAt);
    const to = window.endAt === null ? Infinity : reached(times, window.endAt);
    const range = ranges.get(`${String(from)}:${String(to)}`) ?? {
      from,
      to,
      keys: [],
    };
    range.keys.push(window.key);
    ranges.set(`${String(from)}:${String(to)}`, range);
  }
  return [...ranges.values()];
}

function rowsIn({ bySession, sessionsOf }: RowIndex, range: Range): Row[] {
  const sessions = new Set(
    range.keys.flatMap((key) => [...(sessionsOf.get(key) ?? [])]),
  );
  return [...sessions]
    .flatMap((session) => bySession.get(session) ?? [])
    .filter((row) => {
      const split = Number(row['split']);
      return split >= range.from && split < range.to;
    });
}

export async function usageInWindows(
  db: Database,
  config: WorkflowConfig,
  scope: UsageWindow,
  windows: readonly IssueWindow[],
): Promise<Map<string, IssueAccumulator>> {
  const found = new Map<string, IssueAccumulator>();
  if (windows.length === 0) return found;
  const bounds = windows.map((window) => ({
    ...window,
    endAt: window.endAt === null ? null : window.endAt + 1,
  }));
  const times = [
    ...new Set(
      bounds.flatMap((window) =>
        window.endAt === null
          ? [window.startAt]
          : [window.startAt, window.endAt],
      ),
    ),
  ].sort((a, b) => a - b);
  const markers = await loadMarkers(db, config, { project: scope.project });
  const rows = await windowRows(db, scope, markers, times);
  const index = indexRows(config, markers, rows);
  for (const range of rangesOf(bounds, times)) {
    const { issues } = allocate(config, rowsIn(index, range), markers);
    for (const key of range.keys) {
      const issue = issues.get(key);
      if (issue !== undefined) found.set(key, issue);
    }
  }
  return found;
}
