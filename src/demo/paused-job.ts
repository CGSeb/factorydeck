import type { Database } from '../db/client.ts';
import { job, jobEvent, jobRun } from '../db/schema.ts';
import { referenceOf } from '../issues/reference.ts';

const SECOND = 1000;
const MINUTE = 60 * SECOND;
const DAY = 24 * 60 * MINUTE;

export const PAUSED_ISSUE = 12;
const PAUSED_PULL_REQUEST = 19;
const PAUSED_FOR_MINUTES = 70;

function utcMinute(at: Date): string {
  const iso = at.toISOString();
  return `${iso.slice(0, 10)} ${iso.slice(11, 16)} UTC`;
}

function pausedEvents(started: Date, until: Date) {
  const lines: [string, string][] = [
    ['text', 'Reading the review comments on the pull request.'],
    ['action', 'Read src/ui/ExportMenu.tsx'],
    ['action', 'Edit src/ui/ExportMenu.tsx'],
    ['action', 'pnpm check'],
    ['notice', `Hit the 5-hour rate limit, resets at ${utcMinute(until)}`],
    ['notice', `Paused until ${utcMinute(until)}`],
  ];
  return lines.map(([kind, message], index) => ({
    sequence: index + 1,
    time: new Date(started.getTime() + (index + 1) * MINUTE),
    kind,
    message,
  }));
}

export async function addPausedJob(
  db: Database,
  projectId: number,
  now: Date,
): Promise<void> {
  const queued = new Date(now.getTime() - 25 * MINUTE);
  const started = new Date(queued.getTime() + 20 * SECOND);
  const resume = new Date(now.getTime() + PAUSED_FOR_MINUTES * MINUTE);
  const until = new Date(Math.floor(resume.getTime() / MINUTE) * MINUTE);
  const [created] = await db
    .insert(job)
    .values({
      projectId,
      issueRef: referenceOf(PAUSED_ISSUE),
      agent: 'claude-code',
      kind: 'changes',
      commentUrl: 'https://git.example/comment/2',
      pullRequest: PAUSED_PULL_REQUEST,
      state: 'running',
      createdAt: queued,
      queuedAt: queued,
    })
    .returning({ id: job.id });
  if (created === undefined) return;
  const [run] = await db
    .insert(jobRun)
    .values({
      jobId: created.id,
      attempt: 1,
      runnerName: 'demo-runner',
      queuedAt: queued,
      startedAt: started,
      leaseExpiresAt: new Date(now.getTime() + DAY),
      pausedUntil: until,
    })
    .returning({ id: jobRun.id });
  if (run === undefined) return;
  await db.insert(jobEvent).values(
    pausedEvents(started, until).map((event) => ({
      runId: run.id,
      ...event,
    })),
  );
}
