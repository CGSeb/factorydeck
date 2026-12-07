import { isNumberReference } from '../issues/reference-sql.ts';
import { type SQL, and, eq, gte, inArray, or } from 'drizzle-orm';
import type { Database } from '../db/client.ts';
import { job, jobRun, project, session } from '../db/schema.ts';
import type { StatsBounds } from './bounds.ts';
import type { RunRow, RunStart } from './jobs.ts';
import { sessionTokens } from './run-tokens.ts';
import { waitOf } from './run-wait.ts';

export function ownSessions(rows: readonly RunRow[]): RunRow[] {
  const owner = new Map<string, RunRow>();
  for (const row of rows) {
    if (row.sessionId === null) continue;
    const held = owner.get(row.sessionId);
    const later =
      held === undefined ||
      row.endedAt.getTime() > held.endedAt.getTime() ||
      (row.endedAt.getTime() === held.endedAt.getTime() && row.id > held.id);
    if (later) owner.set(row.sessionId, row);
  }
  return rows.map((row) =>
    row.sessionId === null || owner.get(row.sessionId) === row
      ? row
      : { ...row, sessionTokens: null },
  );
}

function loadTokens(
  db: Database,
  rows: readonly { sessionId: string | null }[],
): Promise<Map<string, number>> {
  return sessionTokens(
    db,
    rows.flatMap((row) => (row.sessionId === null ? [] : [row.sessionId])),
  );
}

function tokenTotal(
  tokens: ReadonlyMap<string, number>,
  sessionId: string | null,
): number | null {
  return sessionId === null ? null : (tokens.get(sessionId) ?? 0);
}

function runsIn(slugs: string[], bounds: StatsBounds): SQL | undefined {
  return and(
    inArray(project.slug, slugs),
    isNumberReference(job.issueRef),
    bounds.previousStart === null
      ? undefined
      : or(
          gte(jobRun.endedAt, new Date(bounds.previousStart)),
          gte(jobRun.startedAt, new Date(bounds.previousStart)),
        ),
  );
}

export async function loadRuns(
  db: Database,
  slugs: string[],
  bounds: StatsBounds,
): Promise<{ ended: RunRow[]; running: RunStart[] }> {
  const rows = await db
    .select({
      id: jobRun.id,
      kind: job.kind,
      runnerName: jobRun.runnerName,
      outcome: jobRun.outcome,
      failure: jobRun.failure,
      queuedAt: jobRun.queuedAt,
      startedAt: jobRun.startedAt,
      endedAt: jobRun.endedAt,
      cancelRequestedAt: job.cancelRequestedAt,
      sessionId: session.id,
    })
    .from(jobRun)
    .innerJoin(job, eq(job.id, jobRun.jobId))
    .innerJoin(project, eq(project.id, job.projectId))
    .leftJoin(session, eq(session.id, jobRun.sessionId))
    .where(runsIn(slugs, bounds));
  const tokens = await loadTokens(db, rows);
  const ended: RunRow[] = [];
  const running: RunStart[] = [];
  for (const row of rows) {
    if (row.outcome === null || row.endedAt === null) {
      running.push({
        startedAt: row.startedAt.getTime(),
        waitMs: waitOf(row.queuedAt, row.startedAt),
      });
      continue;
    }
    ended.push({
      id: row.id,
      kind: row.kind,
      runnerName: row.runnerName,
      outcome: row.outcome,
      failure: row.failure,
      queuedAt: row.queuedAt,
      startedAt: row.startedAt,
      endedAt: row.endedAt,
      cancelRequested: row.cancelRequestedAt !== null,
      sessionId: row.sessionId,
      sessionTokens: tokenTotal(tokens, row.sessionId),
    });
  }
  return { ended, running };
}
