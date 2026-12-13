import { refusalReasons } from './outcome.ts';
import type {
  IssueDetail,
  IssueMilestone,
  LabelChange,
  NeedsSpecMilestone,
  ReportMilestone,
  ReportText,
  SerenityReport,
} from './types.ts';

export interface MilestoneRequest {
  number: number;
  url: string;
  reports: readonly SerenityReport[];
  texts?: readonly ReportText[];
}

function compareAt(a: { at: string }, b: { at: string }): number {
  const left = Date.parse(a.at);
  const right = Date.parse(b.at);
  return left < right ? -1 : left > right ? 1 : 0;
}

export interface ClosedMerge {
  mergedAt: number;
  closedAt: number | null;
}

export function closedMerge(
  issue: { state: string; closedAt: Date | null },
  mergedAt: number | null,
): ClosedMerge | null {
  return issue.state === 'closed' && mergedAt !== null
    ? { mergedAt, closedAt: issue.closedAt?.getTime() ?? null }
    : null;
}

function ignoredRemoval(
  removedAt: string,
  closed: ClosedMerge | null,
): boolean {
  if (closed?.closedAt == null) return false;
  return Date.parse(removedAt) > closed.closedAt;
}

export function needsSpecEpisodes(
  changes: readonly LabelChange[],
  closed: ClosedMerge | null = null,
): NeedsSpecMilestone[] {
  const episodes: NeedsSpecMilestone[] = [];
  let open: NeedsSpecMilestone | null = null;
  for (const change of [...changes].sort(compareAt)) {
    if (change.added) {
      if (open === null) {
        open = { kind: 'needs-spec', at: change.at, removedAt: null };
        episodes.push(open);
      }
    } else if (open !== null && !ignoredRemoval(change.at, closed)) {
      open.removedAt = change.at;
      open = null;
    }
  }
  return episodes;
}

export function openLabelSince(changes: readonly LabelChange[]): string | null {
  const sorted = [...changes].sort(compareAt);
  if (sorted.at(-1)?.added !== true) return null;
  const removal = sorted.findLastIndex((change) => !change.added);
  return sorted[removal + 1]?.at ?? null;
}

function textOf(
  texts: readonly ReportText[] | undefined,
  at: string,
): Pick<ReportMilestone, 'body' | 'commentUrl'> {
  if (texts === undefined) return {};
  const found = texts.find((text) => text.at === at);
  return { body: found?.body ?? null, commentUrl: found?.commentUrl ?? null };
}

export function issueMilestones(
  requests: readonly MilestoneRequest[],
  needsSpec: readonly LabelChange[],
  autoMerge: boolean | null,
  closed: ClosedMerge | null = null,
): IssueMilestone[] {
  const reports = requests.flatMap((request) =>
    request.reports.map((report): IssueMilestone => {
      const reasons = refusalReasons(report, autoMerge);
      return {
        kind: 'report',
        at: report.at,
        request: { number: request.number, url: request.url },
        score: report.score,
        threshold: report.threshold,
        refused: reasons.length > 0,
        reasons,
        ...textOf(request.texts, report.at),
      };
    }),
  );
  return [...reports, ...needsSpecEpisodes(needsSpec, closed)].sort(compareAt);
}

export function milestonesSince(
  milestones: readonly IssueMilestone[],
  startAt: string | null,
): IssueMilestone[] {
  if (startAt === null) return [...milestones];
  const start = Date.parse(startAt);
  return milestones.filter((milestone) => Date.parse(milestone.at) >= start);
}

export function detailInPeriod(
  detail: IssueDetail | null,
  startAt: string | null,
): IssueDetail | null {
  return detail === null
    ? null
    : { ...detail, milestones: milestonesSince(detail.milestones, startAt) };
}
