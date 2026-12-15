import type { Database } from '../db/client.ts';
import { type Row, allocate, groupOf } from '../features/allocate.ts';
import { reached, windowRows } from '../features/usage.ts';
import { issueKey } from '../features/values.ts';
import type { WorkflowConfig } from '../roles/config.ts';
import { type SessionMarkers, loadMarkers } from '../roles/markers.ts';
import type { StatsBounds } from './bounds.ts';
import type { FlowUsage, LoadedIssue } from './flow.ts';

export interface FlowScope {
  project: string | undefined;
  issues: readonly LoadedIssue[];
  bounds: StatsBounds;
}

function splitOf(row: Row): number {
  return Number(row['split']);
}

function refusalsOf(issues: readonly LoadedIssue[]): Map<string, number> {
  return new Map(
    issues.flatMap(({ issue, refusedAt }) =>
      refusedAt === null
        ? []
        : [[issueKey(issue.project, issue.ref), refusedAt] as const],
    ),
  );
}

function reworked(
  config: WorkflowConfig,
  markers: SessionMarkers,
  refusedFrom: ReadonlyMap<string, number>,
  rows: readonly Row[],
): number {
  let tokens = 0;
  if (refusedFrom.size === 0) return tokens;
  for (const row of rows) {
    const group = groupOf(config, markers, row);
    if (group.workItem === null) continue;
    const refused = refusedFrom.get(issueKey(group.project, group.workItem));
    if (refused !== undefined && splitOf(row) >= refused) {
      tokens += group.tokens;
    }
  }
  return tokens;
}

/**
 * Reads the usage of every period of the flow page in one query: the rows are cut at the period
 * bounds and at each refusal, so each period, and the tokens spent after a refusal, are a filter on
 * the rows' split numbers.
 */
export async function flowUsage(
  db: Database,
  config: WorkflowConfig,
  { project, issues, bounds: { start, previousStart } }: FlowScope,
): Promise<FlowUsage> {
  const refusals = refusalsOf(issues);
  const previousFrom = start === null ? null : previousStart;
  const times = [
    ...new Set([
      ...refusals.values(),
      ...(start === null ? [] : [start]),
      ...(previousFrom === null ? [] : [previousFrom]),
    ]),
  ].sort((a, b) => a - b);
  const markers = await loadMarkers(db, config, { project });
  const rows = await windowRows(db, { project, startAt: null }, markers, times);
  const from = start === null ? 0 : reached(times, start);
  const inSplits = (first: number, end: number): Row[] =>
    rows.filter((row) => splitOf(row) >= first && splitOf(row) < end);
  const current = inSplits(from, Infinity);
  const previous =
    previousFrom === null
      ? undefined
      : inSplits(reached(times, previousFrom), from);
  const refusedFrom = new Map(
    [...refusals].map(([key, at]) => [key, reached(times, at)]),
  );
  const rework = (inWindow: readonly Row[]): number =>
    reworked(config, markers, refusedFrom, inWindow);
  return {
    lifetime: allocate(config, rows, markers),
    current: allocate(config, current, markers),
    ...(previous === undefined
      ? {}
      : { previous: allocate(config, previous, markers) }),
    rework: {
      current: rework(current),
      ...(previous === undefined ? {} : { previous: rework(previous) }),
    },
  };
}
