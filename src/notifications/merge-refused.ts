import { and, eq, inArray, sql } from 'drizzle-orm';
import { gitHostRequest } from '../db/schema.ts';
import type { Transaction } from '../db/transaction.ts';
import { refusalReasons } from '../git-host/outcome.ts';
import type { ReportText, SerenityReport } from '../git-host/types.ts';
import type { CollectedSave, FoundNotification } from './found.ts';
import {
  type ScoreReason,
  mergeRefusedKey,
  mergeRefusedMessage,
} from './merge-refused-message.ts';
import { closedIssue, closedIssuesOf } from './merged.ts';

interface ReportedRequest {
  number: number;
  title: string;
  url: string;
  mergedAt: Date | null;
  closes: string[];
  reports: SerenityReport[];
}

interface Fact {
  request: ReportedRequest;
  report: SerenityReport;
  at: Date;
  reasons: ScoreReason[];
}

function reportedRequests(
  tx: Transaction,
  remote: string,
): Promise<ReportedRequest[]> {
  return tx
    .select({
      number: gitHostRequest.number,
      title: gitHostRequest.title,
      url: gitHostRequest.url,
      mergedAt: gitHostRequest.mergedAt,
      closes: gitHostRequest.closes,
      reports: gitHostRequest.reports,
    })
    .from(gitHostRequest)
    .where(
      and(
        eq(gitHostRequest.remote, remote),
        sql`jsonb_array_length(${gitHostRequest.reports}) > 0`,
      ),
    );
}

function scoreReasons(report: SerenityReport): ScoreReason[] {
  return refusalReasons(report, null).filter(
    (reason): reason is ScoreReason => reason !== 'auto-merge-off',
  );
}

function refusedBefore(request: ReportedRequest, at: number): boolean {
  return request.mergedAt === null || at < request.mergedAt.getTime();
}

function factsOf(request: ReportedRequest, from: Date): Fact[] {
  const seen = new Set<number>();
  return request.reports.flatMap((report) => {
    const at = Date.parse(report.at);
    if (Number.isNaN(at) || seen.has(at)) return [];
    seen.add(at);
    const reasons = scoreReasons(report);
    if (reasons.length === 0 || at < from.getTime()) return [];
    if (!refusedBefore(request, at)) return [];
    return [{ request, report, at: new Date(at), reasons }];
  });
}

async function reportTextsOf(
  tx: Transaction,
  remote: string,
  numbers: readonly number[],
): Promise<Map<number, ReportText[]>> {
  if (numbers.length === 0) return new Map();
  const rows = await tx
    .select({
      number: gitHostRequest.number,
      reportTexts: gitHostRequest.reportTexts,
    })
    .from(gitHostRequest)
    .where(
      and(
        eq(gitHostRequest.remote, remote),
        inArray(gitHostRequest.number, [...numbers]),
      ),
    );
  return new Map(rows.map((row) => [row.number, row.reportTexts]));
}

function reportUrlOf(texts: readonly ReportText[], at: Date): string | null {
  const text = texts.find((found) => Date.parse(found.at) === at.getTime());
  return text?.commentUrl ?? null;
}

export async function mergeRefusedNotifications(
  tx: Transaction,
  save: CollectedSave,
  slug: string,
  from: Date,
): Promise<FoundNotification[]> {
  const facts = (await reportedRequests(tx, save.remote)).flatMap((request) =>
    factsOf(request, from),
  );
  const closedBy = await closedIssuesOf(
    tx,
    save.remote,
    facts.map((fact) => fact.request.closes),
  );
  const texts = await reportTextsOf(tx, save.remote, [
    ...new Set(facts.map((fact) => fact.request.number)),
  ]);
  return facts.map(({ request, report, at, reasons }) => ({
    event: 'merge-refused',
    number: request.number,
    key: mergeRefusedKey(request.number, at),
    message: mergeRefusedMessage({
      gitHost: save.gitHost,
      slug,
      request: {
        number: request.number,
        title: request.title,
        url: request.url,
      },
      issues: closedBy(request.closes).map((issue) =>
        closedIssue(issue, save.bugLabel),
      ),
      score: report.score,
      threshold: report.threshold,
      reasons,
      reportUrl: reportUrlOf(texts.get(request.number) ?? [], at),
    }),
    at,
  }));
}
