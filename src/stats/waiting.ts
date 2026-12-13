import { compareReferences } from '../issues/reference.ts';
import type { Database } from '../db/client.ts';
import { type IssueKind, kindOf } from '../git-host/kind.ts';
import type { IssueRow, RequestRow } from '../git-host/query.ts';
import { projectNames } from '../projects/names.ts';
import {
  type Episode,
  MERGED_STAGES,
  type ProjectState,
  issueFacts,
  loadIssues,
} from './autonomy.ts';
import type { SerenityReport } from '../git-host/types.ts';
import {
  type Stop,
  latestReport,
  refusing,
  reportStops,
  storedReports,
} from './stops.ts';
import type { WaitReason, WaitingIssue, WaitingList } from './types.ts';

export interface WaitingFacts {
  project: string;
  number: number | null;
  reference: string;
  title: string;
  kind: IssueKind;
  reasons: WaitReason[];
  since: number | null;
  score?: number;
}

export interface ReasonStart {
  reason: WaitReason;
  since: number | null;
  score: number | null;
}

interface OpenRefusal {
  reason: 'below-threshold' | 'gates-failed';
  at: number;
  score: number | null;
}

interface WaitingState {
  reasons: WaitReason[];
  openEpisodes: Episode[];
  openReports: Stop[];
  refusal: OpenRefusal | null;
}

function openRefusal(
  reports: readonly SerenityReport[],
  openStops: readonly Stop[],
): OpenRefusal | null {
  if (openStops.length === 0) return null;
  const starts = new Set(openStops.map((stop) => stop.at));
  const below = latestReport(
    reports.filter(
      (report) =>
        refusing(report) &&
        starts.has(Date.parse(report.at)) &&
        report.score < report.threshold,
    ),
  );
  return below === null
    ? {
        reason: 'gates-failed',
        at: Math.max(...openStops.map((stop) => stop.at)),
        score: null,
      }
    : {
        reason: 'below-threshold',
        at: Date.parse(below.at),
        score: below.score,
      };
}

function waitingState(
  issue: IssueRow,
  requests: RequestRow[],
  state: ProjectState,
): WaitingState | null {
  const facts = issueFacts(issue, requests, state);
  if (!facts.open || facts.stage === 'closed' || MERGED_STAGES.has(facts.stage))
    return null;
  const reports = storedReports(requests);
  const openReports = reportStops(reports, facts.mergedAt, null).filter(
    (stop) => stop.end === null,
  );
  const openEpisodes = facts.episodes.filter(
    (episode) => episode.removedAt === null,
  );
  const reasons: WaitReason[] = [];
  if (facts.stage === 'blocked') reasons.push('blocked');
  if (openEpisodes.length > 0 || facts.stage === 'needs-spec') {
    reasons.push('spec-question');
  }
  const refusal = openRefusal(reports, openReports);
  if (refusal !== null) reasons.push(refusal.reason);
  if (reasons.length === 0) return null;
  return { reasons, openEpisodes, openReports, refusal };
}

export function waitingFacts(
  issue: IssueRow,
  requests: RequestRow[],
  state: ProjectState,
): WaitingFacts | null {
  const waiting = waitingState(issue, requests, state);
  if (waiting === null) return null;
  const { reasons, openEpisodes, openReports, refusal } = waiting;
  const starts = [
    ...openEpisodes.map((episode) => episode.at),
    ...openReports.map((stop) => stop.at),
  ];
  return {
    project: issue.project,
    number: issue.number,
    reference: issue.ref,
    title: issue.title,
    kind: kindOf(issue, state.bugLabel),
    reasons,
    since: starts.length === 0 ? null : Math.min(...starts),
    ...(refusal?.score == null ? {} : { score: refusal.score }),
  };
}

export function reasonStarts(
  issue: IssueRow,
  requests: RequestRow[],
  state: ProjectState,
  blockedSince: number | null,
): ReasonStart[] {
  const waiting = waitingState(issue, requests, state);
  if (waiting === null) return [];
  const { reasons, openEpisodes, refusal } = waiting;
  return reasons.map((reason) => {
    if (reason === 'blocked') {
      return { reason, since: blockedSince, score: null };
    }
    if (reason === 'spec-question') {
      return { reason, since: openEpisodes.at(-1)?.at ?? null, score: null };
    }
    return {
      reason,
      since: refusal?.at ?? null,
      score: refusal?.score ?? null,
    };
  });
}

export function byLongestWait(left: WaitingFacts, right: WaitingFacts): number {
  if (left.since !== null && right.since !== null && left.since !== right.since)
    return left.since - right.since;
  if (left.since === null && right.since !== null) return 1;
  if (left.since !== null && right.since === null) return -1;
  return compareReferences(right.reference, left.reference);
}

export function waitingRows(
  facts: readonly (WaitingFacts | null)[],
  label: (project: string) => string,
): WaitingIssue[] {
  return facts
    .filter((fact): fact is WaitingFacts => fact !== null)
    .sort(byLongestWait)
    .map((fact) => ({
      project: fact.project,
      projectName: label(fact.project),
      number: fact.number,
      reference: fact.reference,
      title: fact.title,
      kind: fact.kind,
      reasons: fact.reasons,
      since: fact.since === null ? null : new Date(fact.since).toISOString(),
      ...(fact.score === undefined ? {} : { score: fact.score }),
    }));
}

export async function waitingIssues(
  db: Database,
  project: string | undefined,
  kind?: IssueKind,
): Promise<WaitingList> {
  const [facts, names] = await Promise.all([
    loadIssues(db, project, waitingFacts),
    projectNames(db),
  ]);
  const kept =
    kind === undefined ? facts : facts.filter((fact) => fact?.kind === kind);
  return {
    issues: waitingRows(kept, (name) => names.label(name)),
    projects: names.options(),
  };
}
