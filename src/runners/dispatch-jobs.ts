import { eq } from 'drizzle-orm';
import { job } from '../db/schema.ts';
import type { Transaction } from '../db/transaction.ts';
import { OPEN_STATES, REMOTE_CHANGED } from './job-types.ts';

type JobRow = Pick<
  typeof job.$inferSelect,
  | 'issueRef'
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
  open: ReadonlySet<string>;
  lastEnded: ReadonlyMap<string, Date>;
}

export async function jobFacts(tx: Transaction, id: number): Promise<JobFacts> {
  const rows: JobRow[] = await tx
    .select({
      issueRef: job.issueRef,
      state: job.state,
      finishedAt: job.finishedAt,
      cancelReason: job.cancelReason,
      cancelRequestedBy: job.cancelRequestedBy,
      failure: job.failure,
    })
    .from(job)
    .where(eq(job.projectId, id));
  const open = new Set<string>();
  const lastEnded = new Map<string, Date>();
  for (const row of rows) {
    if (OPEN_STATES.some((state) => state === row.state)) {
      open.add(row.issueRef);
    }
    if (row.finishedAt === null || systemCancel(row)) continue;
    const known = lastEnded.get(row.issueRef);
    if (known === undefined || row.finishedAt > known) {
      lastEnded.set(row.issueRef, row.finishedAt);
    }
  }
  return { open, lastEnded };
}
