import { eq } from 'drizzle-orm';
import { job } from '../db/schema.ts';
import type { Transaction } from '../ingest/store.ts';
import { OPEN_STATES, REMOTE_CHANGED } from './job-types.ts';

type JobRow = Pick<
  typeof job.$inferSelect,
  | 'issueNumber'
  | 'state'
  | 'finishedAt'
  | 'cancelReason'
  | 'cancelRequestedBy'
  | 'failure'
>;

function systemCancel(row: JobRow): boolean {
  return (
    row.state === 'cancelled' &&
    row.cancelRequestedBy === null &&
    (row.cancelReason !== null || row.failure === REMOTE_CHANGED)
  );
}

export interface JobFacts {
  open: ReadonlySet<number>;
  lastEnded: ReadonlyMap<number, Date>;
}

export async function jobFacts(tx: Transaction, id: number): Promise<JobFacts> {
  const rows: JobRow[] = await tx
    .select({
      issueNumber: job.issueNumber,
      state: job.state,
      finishedAt: job.finishedAt,
      cancelReason: job.cancelReason,
      cancelRequestedBy: job.cancelRequestedBy,
      failure: job.failure,
    })
    .from(job)
    .where(eq(job.projectId, id));
  const open = new Set<number>();
  const lastEnded = new Map<number, Date>();
  for (const row of rows) {
    if (OPEN_STATES.some((state) => state === row.state)) {
      open.add(row.issueNumber);
    }
    if (row.finishedAt === null || systemCancel(row)) continue;
    const known = lastEnded.get(row.issueNumber);
    if (known === undefined || row.finishedAt > known) {
      lastEnded.set(row.issueNumber, row.finishedAt);
    }
  }
  return { open, lastEnded };
}
