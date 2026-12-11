import { eq } from 'drizzle-orm';
import { gitHostIssue, job, jobRun, project } from '../db/schema.ts';
import { START } from './auth-app.ts';
import type { HeartbeatTest } from './runner-heartbeat.ts';

export const REMOTE = 'github.com/example-org/shop';

export interface RunValues {
  reference: string;
  runId?: number;
  startedAt?: Date;
  kind?: 'build' | 'fix' | 'answer' | 'changes';
  state?: string;
  cancelRequestedAt?: Date | null;
  pausedUntil?: Date | null;
  pullRequest?: number;
}

export interface RunnerAnswer {
  id: number;
  name: string;
  busy: number;
  runningJobs: Record<string, unknown>[];
}

export function at(ms: number): Date {
  return new Date(START.getTime() + ms);
}

async function projectId(t: HeartbeatTest): Promise<number> {
  const [row] = await t.h.db
    .select({ id: project.id })
    .from(project)
    .where(eq(project.slug, 'shop'));
  return row?.id ?? 0;
}
export async function addIssue(
  t: HeartbeatTest,
  number: number,
  title: string,
  labels: string[] = [],
): Promise<void> {
  await t.h.db.insert(gitHostIssue).values({
    remote: REMOTE,
    ref: String(number),
    number,
    title,
    state: 'open',
    labels: labels.map((name) => ({ name, color: null })),
    url: `https://${REMOTE}/issues/${String(number)}`,
    createdAt: START,
    updatedAt: START,
  });
}
function kindValues(kind: RunValues['kind'] = 'build', pullRequest?: number) {
  return {
    kind,
    commentUrl:
      kind === 'answer' || kind === 'changes'
        ? `https://${REMOTE}/issues/1#issuecomment-1`
        : null,
    pullRequest: kind === 'changes' ? (pullRequest ?? 41) : null,
  };
}
export async function addRun(
  t: HeartbeatTest,
  runnerId: number,
  values: RunValues,
): Promise<{ jobId: number; runId: number }> {
  const [created] = await t.h.db
    .insert(job)
    .values({
      projectId: await projectId(t),
      issueRef: values.reference,
      agent: 'claude-code',
      state: values.state ?? 'running',
      ...kindValues(values.kind, values.pullRequest),
      cancelRequestedAt: values.cancelRequestedAt ?? null,
      createdAt: START,
      queuedAt: START,
    })
    .returning({ id: job.id });
  const jobId = created?.id ?? 0;
  const [run] = await t.h.db
    .insert(jobRun)
    .values({
      ...(values.runId === undefined ? {} : { id: values.runId }),
      jobId,
      attempt: 1,
      runnerId,
      runnerName: 'runner',
      startedAt: values.startedAt ?? START,
      leaseExpiresAt: at(60_000),
      pausedUntil: values.pausedUntil ?? null,
    })
    .returning({ id: jobRun.id });
  return { jobId, runId: run?.id ?? 0 };
}
