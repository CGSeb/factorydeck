import { eq } from 'drizzle-orm';
import type { Database } from '../db/client.ts';
import { job, jobRun, project } from '../db/schema.ts';
import { EXAMPLE_APP } from './sessions.ts';

const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;

interface DemoRun {
  kind: 'build' | 'fix' | 'answer' | 'changes';
  outcome: 'succeeded' | 'failed' | 'cancelled' | 'idle' | 'lost';
  daysAgo: number;
  minutes: number;
  failure?: string;
  cancelRequested?: boolean;
}

const FAILURES = [
  'Could not update the repository: remote unreachable',
  'Could not start the test stack: no Docker daemon',
  'agent exited with code 1',
  'This runner cannot run answer jobs',
  'The runner was stopped',
  'Tests failed',
];

function demoRuns(): DemoRun[] {
  const runs: DemoRun[] = [];
  const kinds = ['build', 'fix', 'answer', 'changes'] as const;
  for (let index = 0; index < 48; index += 1) {
    const kind = kinds[index % kinds.length] ?? 'build';
    const daysAgo = (index * 7) % 56;
    const minutes = 6 + ((index * 13) % 70);
    if (index % 6 === 5) {
      runs.push({
        kind,
        outcome: 'failed',
        daysAgo,
        minutes,
        failure: FAILURES[Math.floor(index / 6) % FAILURES.length] ?? '',
      });
    } else if (index % 11 === 10) {
      runs.push({ kind, outcome: 'idle', daysAgo, minutes: 30 });
    } else if (index % 13 === 12) {
      runs.push({ kind, outcome: 'lost', daysAgo, minutes: 12 });
    } else if (index % 9 === 8) {
      runs.push({ kind, outcome: 'cancelled', daysAgo, minutes: 3 });
    } else if (index % 17 === 16) {
      runs.push({
        kind,
        outcome: 'lost',
        daysAgo,
        minutes: 9,
        cancelRequested: true,
      });
    } else {
      runs.push({ kind, outcome: 'succeeded', daysAgo, minutes });
    }
  }
  return runs;
}

export async function addDemoJobs(db: Database, now: Date): Promise<void> {
  const [found] = await db
    .select({ id: project.id })
    .from(project)
    .where(eq(project.slug, EXAMPLE_APP));
  if (found === undefined) return;
  let number = 100;
  for (const run of demoRuns()) {
    const ended = new Date(now.getTime() - run.daysAgo * DAY - MINUTE);
    const started = new Date(ended.getTime() - run.minutes * MINUTE);
    const [created] = await db
      .insert(job)
      .values({
        projectId: found.id,
        issueNumber: number++,
        agent: 'claude-code',
        kind: run.kind,
        state: run.outcome === 'succeeded' ? 'succeeded' : 'failed',
        createdAt: started,
        queuedAt: started,
        finishedAt: ended,
        cancelRequestedAt: run.cancelRequested === true ? ended : null,
        ...(run.kind === 'answer' || run.kind === 'changes'
          ? { commentUrl: 'https://git.example/comment/1' }
          : {}),
        ...(run.kind === 'changes' ? { pullRequest: 1 } : {}),
      })
      .returning({ id: job.id });
    if (created === undefined) continue;
    await db.insert(jobRun).values({
      jobId: created.id,
      attempt: 1,
      runnerName: 'demo-runner',
      startedAt: started,
      leaseExpiresAt: ended,
      endedAt: ended,
      outcome: run.outcome,
      failure: run.failure ?? null,
    });
  }
}
