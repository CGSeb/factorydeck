import {
  BUG_GROUPS,
  type BugCounts,
  type BugFix,
  type BugGroup,
  type BugList,
  type BugRow,
} from '../bugs/types.ts';
import type { Reproduced } from '../git-host/types.ts';
import type { Period } from '../overview/types.ts';
import type { GroupMarker } from './components/DataTable.tsx';
import type { GroupStripItem } from './components/GroupStrip.tsx';
import {
  type ShownColumn,
  shownColumns,
} from './components/grouped-columns.ts';
import type { Tone } from './components/label-styles.ts';
import { MISSING, formatElapsed } from './format.ts';
import type { GroupFoldsConfig } from './group-folds.ts';

export const BUG_PAGE_ROWS = 20;

export const BUG_STAGE_PARAM = 'stage';

export const BUG_GROUP_LABELS: Record<BugGroup, string> = {
  open: 'Open',
  fixing: 'Fixing',
  fixed: 'Fixed',
};

export const BUG_GROUP_MARKERS: Record<BugGroup, GroupMarker> = {
  open: { stage: 'ready' },
  fixing: { stage: 'working' },
  fixed: { stage: 'merged' },
};

export const BUG_GROUP_FOLDS: GroupFoldsConfig<BugGroup> = {
  page: 'bugs',
  groups: BUG_GROUPS,
  folded: ['fixed'],
};

export const NO_BUG_TEXT = 'No open bug, and no bug fixed in this period.';

export const NO_BUG_IN_STAGE_TEXT = 'No bug in this stage.';

export function bugStageOf(params: URLSearchParams): BugGroup | null {
  const value = params.get(BUG_STAGE_PARAM);
  return BUG_GROUPS.find((group) => group === value) ?? null;
}

export function withBugStage(
  current: URLSearchParams,
  stage: BugGroup | null,
): URLSearchParams {
  const next = new URLSearchParams(current);
  if (stage === null) next.delete(BUG_STAGE_PARAM);
  else next.set(BUG_STAGE_PARAM, stage);
  return next;
}

function sumOf(
  rows: readonly BugRow[],
  value: (row: BugRow) => number,
): number {
  return rows.reduce((sum, row) => sum + value(row), 0);
}

export function bugStageItems(
  groups: BugList['groups'],
): GroupStripItem<BugGroup>[] {
  return BUG_GROUPS.map((group) => {
    const rows = groups[group];
    const priced = rows.filter((row) => row.costUsd !== null);
    return {
      group,
      label: BUG_GROUP_LABELS[group],
      marker: BUG_GROUP_MARKERS[group],
      count: rows.length,
      ...(group === 'fixed' ? { tone: 'success' as const } : {}),
      tokens: {
        counts: {
          input: sumOf(rows, (row) => row.tokenCounts.input),
          output: sumOf(rows, (row) => row.tokenCounts.output),
          cacheRead: sumOf(rows, (row) => row.tokenCounts.cacheRead),
          cacheWrite: sumOf(rows, (row) => row.tokenCounts.cacheWrite),
        },
        costUsd:
          rows.length > 0 && priced.length === 0
            ? null
            : sumOf(priced, (row) => row.costUsd ?? 0),
      },
    };
  });
}

export type ShownRows = Record<BugGroup, number>;

export const FIRST_SHOWN_ROWS: ShownRows = {
  open: BUG_PAGE_ROWS,
  fixing: BUG_PAGE_ROWS,
  fixed: BUG_PAGE_ROWS,
};

export const NO_BUG_TICKETS_TEXT =
  'No project here uses bug tickets. Run /setup-factory in a project to add them.';

const REPRODUCED_TEXTS: Record<Reproduced, { text: string; tone: Tone }> = {
  'failed-on-main': { text: 'Failed on main', tone: 'success' },
  'passed-on-main': { text: 'Passed on main', tone: 'warning' },
  'did-not-run-on-main': { text: 'Did not run on main', tone: 'warning' },
  'no-test': { text: 'No test', tone: 'warning' },
};

export function reproducedOf(fix: BugFix | null): {
  text: string;
  tone: Tone | null;
} {
  const value = fix?.reproduced ?? null;
  return value === null
    ? { text: MISSING, tone: null }
    : REPRODUCED_TEXTS[value];
}

function between(from: string, to: string | number): string {
  const end = typeof to === 'number' ? to : Date.parse(to);
  return formatElapsed(end - Date.parse(from));
}

export function ageText(row: BugRow, group: BugGroup, now: Date): string {
  const start = row.version.startedAt;
  if (group !== 'fixed') {
    return `Open for ${between(start, now.getTime())}`;
  }
  if (row.mergedAt !== null) return `Fixed in ${between(start, row.mergedAt)}`;
  if (row.closedAt !== null) {
    return `Closed after ${between(start, row.closedAt)}`;
  }
  return MISSING;
}

function endOf(row: BugRow, group: BugGroup, now: Date): number | null {
  if (group !== 'fixed') return now.getTime();
  const end = row.mergedAt ?? row.closedAt;
  return end === null ? null : Date.parse(end);
}

export function ageSpan(
  row: BugRow,
  group: BugGroup,
  now: Date,
): number | null {
  const end = endOf(row, group, now);
  if (end === null) return null;
  const span = end - Date.parse(row.version.startedAt);
  return Number.isFinite(span) ? Math.max(0, span) : null;
}

export function ageShares(
  rows: readonly BugRow[],
  group: BugGroup,
  now: Date,
): (row: BugRow) => number | null {
  const spans = rows.map((row) => ageSpan(row, group, now));
  const longest = Math.max(0, ...spans.map((span) => span ?? 0));
  return (row) => {
    const span = ageSpan(row, group, now);
    if (span === null) return null;
    return longest === 0 ? 1 : span / longest;
  };
}

export const BUG_GROUP_NOTES: Record<Exclude<BugGroup, 'fixed'>, string> = {
  open: 'longest open first',
  fixing: 'latest activity first',
};

export const FIXED_PERIOD_NOTES: Record<Period, string> = {
  today: 'today',
  '7d': 'in the last 7 days',
  '30d': 'in the last 30 days',
  all: 'all time',
};

export function groupNote(group: BugGroup, period: Period): string {
  return group === 'fixed'
    ? FIXED_PERIOD_NOTES[period]
    : BUG_GROUP_NOTES[group];
}

export function bugSummary({ open, fixed, closed }: BugCounts): string {
  const base = `${String(open)} open · ${String(fixed)} fixed`;
  return closed === 0
    ? base
    : `${base} · ${String(closed)} closed without a fix`;
}

export const BUG_TABLE_MIN_WIDTH = '1200px';

export function bugColumns(showProject: boolean): ShownColumn[] {
  return shownColumns([
    { label: 'Bug', width: 34 },
    { label: 'Project', width: 7, shown: showProject },
    { label: 'Stage', width: 14 },
    { label: 'Age', width: 9 },
    { label: 'Reproduced', width: 13 },
    { label: 'Serenity', width: 7, numeric: true },
    { label: 'Tokens', width: 6, numeric: true },
    { label: 'Job', width: 10 },
  ]);
}
