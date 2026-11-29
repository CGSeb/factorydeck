import { homedir } from 'node:os';
import type { Database } from '../db/client.ts';
import { text } from '../features/values.ts';
import type { WorkItemIssue } from '../git-host/types.ts';
import { lookupIssues } from '../git-host/work-items.ts';
import { PERIOD_LABELS } from '../overview/types.ts';
import type { WorkflowConfig } from '../roles/config.ts';
import { formatTokens } from '../ui/format.ts';
import { type FrictionQuery, type FrictionWindow, loadWindow } from './load.ts';
import { locationOf } from './log-files.ts';
import { isShellTool } from './occurrence-excerpts.ts';
import { detailsOf, latestOccurrences, loadTexts } from './occurrences.ts';
import { statsOfWindow } from './query.ts';
import {
  type ReportGroup,
  agentOf,
  pickDistinct,
  reportGroups,
} from './report-groups.ts';
import {
  MAX_GROUPS_WITH_OCCURRENCES,
  type ReportContext,
  type ReportHeader,
  reportMarkdown,
} from './report-markdown.ts';
import {
  type ReportOccurrence,
  storedReportTexts,
} from './report-occurrences.ts';
import {
  type EarlierReport,
  type GroupStatus,
  earlierReports,
  rowsSince,
  tagGroups,
} from './reported.ts';
import { inPeriodOf, roleFrictionsOf } from './selection.ts';
import type { LoadedRow } from './threads.ts';
import {
  type FrictionStats,
  type FrictionSubject,
  KIND_LABELS,
} from './types.ts';

export const REPORT_OCCURRENCES = 3;
export const OTHER_TOOL_CANDIDATES = 30;

export interface ReportQuery extends FrictionQuery {
  project: string;
}

function dateTimeFormat(timeZone: string): Intl.DateTimeFormat {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  });
}

function partsOf(format: Intl.DateTimeFormat, at: number): Map<string, string> {
  return new Map(
    format.formatToParts(new Date(at)).map((part) => [part.type, part.value]),
  );
}

export function dateTimeIn(timeZone: string): {
  dateTime: (at: string) => string;
  date: (at: number) => string;
} {
  const format = dateTimeFormat(timeZone);
  const date = (at: number): string => {
    const parts = partsOf(format, at);
    return `${parts.get('year') ?? ''}-${parts.get('month') ?? ''}-${parts.get('day') ?? ''}`;
  };
  return {
    date,
    dateTime: (at) => {
      const moment = Date.parse(at);
      const parts = partsOf(format, moment);
      return `${date(moment)} ${parts.get('hour') ?? ''}:${parts.get('minute') ?? ''}`;
    },
  };
}

function issueTitleOf(issue: WorkItemIssue): string | null {
  if (issue.status === 'found') return issue.title;
  if (issue.status === 'not-found') return '(not found)';
  return null;
}

function subjectFilter(subject: FrictionSubject | null): string[] {
  if (subject === null) return [];
  if (subject.kind === 'session') {
    const title = subject.title ?? '';
    return [`Session: ${title === '' ? subject.id : title}`];
  }
  const title = issueTitleOf(subject.issue);
  const number = `#${String(subject.number)}`;
  return [`Issue: ${title === null ? number : `${number} ${title}`}`];
}

function filtersOf(query: ReportQuery, subject: FrictionSubject | null) {
  return [
    ...(query.kind === undefined ? [] : [`Kind: ${KIND_LABELS[query.kind]}`]),
    ...(query.role === undefined ? [] : [`Role: ${query.role}`]),
    ...subjectFilter(subject),
  ];
}

function earliestOf(
  loaded: FrictionWindow,
  rows: readonly LoadedRow[],
  role: string | undefined,
): number | null {
  const moments = [
    ...loaded.calls
      .filter(
        (group) =>
          group.inPeriod && (role === undefined || group.role === role),
      )
      .flatMap((group) => (group.slot === null ? [] : [group.slot])),
    ...rows.map((row) => Date.parse(row.at)),
  ];
  return moments.length === 0 ? null : Math.min(...moments);
}

function contextOf(
  query: ReportQuery,
  stats: FrictionStats,
): ReportContext | null {
  if (query.kind !== undefined) return null;
  const { medianPeak } = stats.context;
  return {
    medianPeak:
      medianPeak === null
        ? '—'
        : formatTokens(medianPeak).replace(/\.0(?=[KMBT]$)/, ''),
    compacted: stats.context.compacted,
    threads: stats.context.threads.length,
  };
}

function candidatesOf(group: ReportGroup): LoadedRow[] {
  if (group.kind === 'tool-error' && !group.shell) {
    return group.rows.slice(0, OTHER_TOOL_CANDIDATES);
  }
  const keyOf = (row: LoadedRow): string =>
    group.kind === 'stop-blocked'
      ? rowKey(row)
      : (row.commandHash ?? rowKey(row));
  return pickDistinct(group.rows, keyOf, REPORT_OCCURRENCES);
}

function rowKey(row: LoadedRow): string {
  return `id:${text(row.source['id'])}`;
}

async function occurrencesOf(
  db: Database,
  groups: readonly ReportGroup[],
  home: string,
): Promise<Map<string, ReportOccurrence[]>> {
  const shown = groups.slice(0, MAX_GROUPS_WITH_OCCURRENCES);
  const candidates = new Map(
    shown.map((group) => [group.key, candidatesOf(group)]),
  );
  const located = [...candidates.values()]
    .flat()
    .map((row) => locationOf(row.source, rowKey(row)));
  const { stored, found } = await loadTexts(db, located, home);
  const details = await detailsOf(db, located, found, stored);
  const shellOf = (row: LoadedRow) => isShellTool(agentOf(row), row.tool);
  const textsOf = (row: LoadedRow) => {
    const kept = stored.get(rowKey(row));
    return kept === undefined
      ? (found.get(rowKey(row)) ?? null)
      : storedReportTexts(kept, shellOf(row));
  };
  return new Map(
    shown.map((group) => {
      const rows = candidates.get(group.key) ?? [];
      const picked =
        group.kind === 'tool-error' && !group.shell
          ? pickDistinct(
              rows,
              (row) => {
                const texts = textsOf(row);
                return texts?.kind === 'tool-error'
                  ? `input:${texts.input}`
                  : rowKey(row);
              },
              REPORT_OCCURRENCES,
            )
          : rows;
      return [
        group.key,
        latestOccurrences(picked).map((row) => ({
          at: row.at,
          role: row.thread.role,
          workItem: row.thread.workItem,
          sessionId: row.sessionId,
          sessionTitle:
            row.sessionTitle === ''
              ? row.sessionId.slice(0, 8)
              : row.sessionTitle,
          shell: shellOf(row),
          exitCode: row.exitCode,
          details: details.get(rowKey(row)) ?? 'gone',
          texts: textsOf(row),
        })),
      ];
    }),
  );
}

async function issueTitles(
  db: Database,
  project: string,
  groups: readonly ReportGroup[],
): Promise<(number: number) => string | null> {
  const numbers = [
    ...new Set(
      groups.flatMap((group) =>
        group.rows.flatMap((row) =>
          row.thread.workItem === null ? [] : [row.thread.workItem],
        ),
      ),
    ),
  ];
  if (numbers.length === 0) return () => null;
  const issueOf = await lookupIssues(
    db,
    numbers.map((number) => ({ project, number })),
  );
  return (number) => {
    const issue = issueOf({ project, number });
    return issue === null ? null : issueTitleOf(issue);
  };
}

function occurrenceGroup(
  group: ReportGroup,
  status: GroupStatus | undefined,
): ReportGroup {
  return status?.kind === 'reported'
    ? rowsSince(group, new Date(status.reportedAt))
    : group;
}

export interface BuiltReport {
  markdown: string;
  groups: ReportGroup[];
  now: number;
}

export async function buildReport(
  db: Database,
  query: ReportQuery,
  config: WorkflowConfig,
  { home, reports }: { home: string; reports: readonly EarlierReport[] },
): Promise<BuiltReport> {
  const loaded = await loadWindow(db, query, config);
  const stats = await statsOfWindow(db, query, config, loaded);
  const rows = roleFrictionsOf(loaded, query.role)
    .filter(inPeriodOf(loaded))
    .filter((row) => query.kind === undefined || row.kind === query.kind);
  const groups = reportGroups(rows);
  const tagged = tagGroups(groups, reports);
  const { date, dateTime } = dateTimeIn(query.timeZone);
  const now = (query.now ?? new Date()).getTime();
  const from = loaded.startMs ?? earliestOf(loaded, rows, query.role) ?? now;
  const header: ReportHeader = {
    projectName: loaded.names.label(query.project),
    periodLabel: PERIOD_LABELS[query.period],
    from: date(from),
    to: date(now),
    timeZone: query.timeZone,
    filters: filtersOf(query, loaded.subject),
    frictions: stats.frictions,
    apiCalls: stats.apiCalls,
  };
  const [occurrences, issueTitle] = await Promise.all([
    occurrencesOf(
      db,
      tagged.groups.map((group) =>
        occurrenceGroup(group, tagged.statuses.get(group.key)),
      ),
      home,
    ),
    issueTitles(db, query.project, tagged.groups),
  ]);
  const markdown = reportMarkdown({
    header,
    groups: tagged.groups,
    statuses: tagged.statuses,
    notSeen: tagged.notSeen,
    occurrences,
    issueTitle,
    formatAt: dateTime,
    context: contextOf(query, stats),
  });
  return { markdown, groups, now };
}

export async function frictionReport(
  db: Database,
  query: ReportQuery,
  config: WorkflowConfig,
  home: string = homedir(),
): Promise<string> {
  const reports = await earlierReports(db, query.project);
  return (await buildReport(db, query, config, { home, reports })).markdown;
}
