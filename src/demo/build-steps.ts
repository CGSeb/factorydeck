import { and, asc, eq } from 'drizzle-orm';
import type { Database } from '../db/client.ts';
import { job, jobEvent, jobRun } from '../db/schema.ts';

const SECOND = 1000;

function work(what: string, count: number): [string, string][] {
  return Array.from({ length: count }, (_, index) => [
    index % 2 === 0 ? 'action' : 'text',
    `${what}, step ${String(index + 1)}`,
  ]);
}

function buildLines(issue: string): [string, string][] {
  return [
    ['text', 'Claude Code started with claude-opus'],
    ['action', 'Start the test stack (compose.test.yaml)'],
    ['action', 'Read docs/agents/factory.yml'],
    ['action', `Start a subagent: Worker for #${issue}`],
    ...work('Build the feature', 14),
    ['action', `Start a subagent: Review #${issue}`],
    ...work('Review the branch', 10),
    ['action', `Start a subagent: Worker for #${issue}: fix the findings`],
    ...work('Fix the findings', 8),
    ['action', `Start a subagent: Review #${issue}`],
    ...work('Review the fixes', 10),
    ['action', `Start a subagent: Review #${issue}`],
    ...work('Review again', 6),
    ['action', 'Start a subagent: Explore the cache code'],
    ...work('Explore', 4),
    ['action', `Start a subagent: Ship #${issue}`],
    ...work('Ship the branch', 8),
    ['summary', 'Finished after 64 turns in 41m'],
  ];
}

export async function addBuildStepEvents(
  db: Database,
  projectId: number,
): Promise<void> {
  const [found] = await db
    .select({ run: jobRun.id, issue: job.issueRef, at: jobRun.startedAt })
    .from(job)
    .innerJoin(jobRun, eq(jobRun.jobId, job.id))
    .where(
      and(
        eq(job.projectId, projectId),
        eq(job.kind, 'build'),
        eq(job.state, 'succeeded'),
      ),
    )
    .orderBy(asc(job.id))
    .limit(1);
  if (found === undefined) return;
  await db.insert(jobEvent).values(
    buildLines(found.issue).map(([kind, message], index) => ({
      runId: found.run,
      sequence: index + 1,
      time: new Date(found.at.getTime() + (index + 1) * 4 * SECOND),
      kind,
      message,
    })),
  );
}
