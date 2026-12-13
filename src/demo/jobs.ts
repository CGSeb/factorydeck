import { referenceOf } from '../issues/reference.ts';
import { eq } from 'drizzle-orm';
import type { Database } from '../db/client.ts';
import { job, jobRun, project } from '../db/schema.ts';
import { addBuildStepEvents } from './build-steps.ts';
import { addPausedJob } from './paused-job.ts';
import { DEMO_SESSIONS, EXAMPLE_APP } from './sessions.ts';

const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;
const SECOND = 1000;

interface DemoRun {
  kind: 'build' | 'fix' | 'answer' | 'changes';
  outcome: 'succeeded' | 'failed' | 'cancelled' | 'idle' | 'lost';
  daysAgo: number;
  minutes: number;
  waitSeconds: number;
  sessionId: string | null;
  failure?: string;
  cancelRequested?: boolean;
}

const RUNNERS = ['demo-runner', 'Demo-Box', 'demo-runner', 'DEMO-RUNNER'];

const FAILURES = [
  'Could not update the repository: remote unreachable',
  'Could not start the test stack: no Docker daemon',
  'agent exited with code 1',
  'This runner cannot run answer jobs',
  'The runner was stopped',
  'Tests failed',
];

const SESSION_IDS = DEMO_SESSIONS.filter(
  (session) => session.project === EXAMPLE_APP,
).map((session) => session.id);

type Timing = Pick<DemoRun, 'waitSeconds' | 'sessionId'>;

function timingOf(index: number): Timing {
  return {
    waitSeconds: index % 7 === 6 ? 0 : 5 + ((index * 41) % 170),
    sessionId:
      index % 4 === 3
        ? null
        : (SESSION_IDS[index % SESSION_IDS.length] ?? null),
  };
}

function demoRuns(): DemoRun[] {
  const runs: DemoRun[] = [];
  const kinds = ['build', 'fix', 'answer', 'changes'] as const;
  for (let index = 0; index < 48; index += 1) {
    const kind = kinds[index % kinds.length] ?? 'build';
    const daysAgo = (index * 7) % 56;
    const minutes = 6 + ((index * 13) % 70);
    const timing = timingOf(index);
    if (index % 6 === 5) {
      runs.push({
        kind,
        outcome: 'failed',
        daysAgo,
        minutes,
        ...timing,
        failure: FAILURES[Math.floor(index / 6) % FAILURES.length] ?? '',
      });
    } else if (index % 11 === 10) {
      runs.push({ kind, outcome: 'idle', daysAgo, minutes: 30, ...timing });
    } else if (index % 13 === 12) {
      runs.push({ kind, outcome: 'lost', daysAgo, minutes: 12, ...timing });
    } else if (index % 9 === 8) {
      runs.push({ kind, outcome: 'cancelled', daysAgo, minutes: 3, ...timing });
    } else if (index % 17 === 16) {
      runs.push({
        kind,
        outcome: 'lost',
        daysAgo,
        minutes: 9,
        ...timing,
        cancelRequested: true,
      });
    } else {
      runs.push({ kind, outcome: 'succeeded', daysAgo, minutes, ...timing });
    }
  }
  return runs;
}

function runnerOf(index: number): string {
  return RUNNERS[index % RUNNERS.length] ?? 'demo-runner';
}

function isRerun(run: DemoRun, index: number): boolean {
  return run.outcome === 'succeeded' && index % 4 === 2;
}

async function addFailedAttempt(
  db: Database,
  jobId: number,
  runnerName: string,
  before: Date,
): Promise<void> {
  await db.insert(jobRun).values({
    jobId,
    attempt: 1,
    runnerName,
    startedAt: new Date(before.getTime() - 40 * MINUTE),
    leaseExpiresAt: before,
    endedAt: new Date(before.getTime() - 5 * MINUTE),
    outcome: 'failed',
    failure: 'Tests failed',
  });
}

export const VERSIONED_BUG = 49;
export const MISSING_ISSUE = 77;
export const QUEUED_ISSUE = 78;
export const FAILING_BUG = 42;

interface IssuePageJob {
  issue: number;
  kind: 'build' | 'fix';
  state: 'running' | 'succeeded' | 'failed' | 'cancelled';
  queuedMinutesAgo: number;
  minutes: number;
}

const ISSUE_PAGE_JOBS: readonly IssuePageJob[] = [
  {
    issue: VERSIONED_BUG,
    kind: 'fix',
    state: 'failed',
    queuedMinutesAgo: 6 * 24 * 60,
    minutes: 25,
  },
  {
    issue: VERSIONED_BUG,
    kind: 'fix',
    state: 'cancelled',
    queuedMinutesAgo: 15 * 60,
    minutes: 2,
  },
  {
    issue: VERSIONED_BUG,
    kind: 'fix',
    state: 'failed',
    queuedMinutesAgo: 10 * 60,
    minutes: 40,
  },
  {
    issue: VERSIONED_BUG,
    kind: 'fix',
    state: 'running',
    queuedMinutesAgo: 12,
    minutes: 0,
  },
  {
    issue: FAILING_BUG,
    kind: 'fix',
    state: 'failed',
    queuedMinutesAgo: 2 * 24 * 60,
    minutes: 18,
  },
  {
    issue: FAILING_BUG,
    kind: 'fix',
    state: 'failed',
    queuedMinutesAgo: 20 * 60,
    minutes: 22,
  },
  {
    issue: MISSING_ISSUE,
    kind: 'build',
    state: 'cancelled',
    queuedMinutesAgo: 2 * 60,
    minutes: 1,
  },
];

async function addIssuePageJobs(
  db: Database,
  projectId: number,
  now: Date,
): Promise<void> {
  for (const item of ISSUE_PAGE_JOBS) {
    const queued = new Date(now.getTime() - item.queuedMinutesAgo * MINUTE);
    const started = new Date(queued.getTime() + 20 * SECOND);
    const running = item.state === 'running';
    const ended = running
      ? null
      : new Date(started.getTime() + item.minutes * MINUTE);
    const [created] = await db
      .insert(job)
      .values({
        projectId,
        issueRef: referenceOf(item.issue),
        agent: 'claude-code',
        kind: item.kind,
        state: item.state,
        createdAt: queued,
        queuedAt: queued,
        finishedAt: ended,
        failure: item.state === 'failed' ? 'Tests failed' : null,
      })
      .returning({ id: job.id });
    if (created === undefined) continue;
    await db.insert(jobRun).values({
      jobId: created.id,
      attempt: 1,
      runnerName: 'demo-runner',
      queuedAt: queued,
      startedAt: started,
      leaseExpiresAt: ended ?? new Date(now.getTime() + DAY),
      endedAt: ended,
      outcome: running ? null : item.state,
      failure: item.state === 'failed' ? 'Tests failed' : null,
    });
  }
}

async function addQueuedJob(
  db: Database,
  projectId: number,
  now: Date,
): Promise<void> {
  const queued = new Date(now.getTime() - 8 * MINUTE);
  await db.insert(job).values({
    projectId,
    issueRef: referenceOf(QUEUED_ISSUE),
    agent: 'claude-code',
    kind: 'build',
    state: 'queued',
    createdAt: queued,
    queuedAt: queued,
  });
}

export async function addDemoJobs(db: Database, now: Date): Promise<void> {
  const [found] = await db
    .select({ id: project.id })
    .from(project)
    .where(eq(project.slug, EXAMPLE_APP));
  if (found === undefined) return;
  await addIssuePageJobs(db, found.id, now);
  await addQueuedJob(db, found.id, now);
  await addPausedJob(db, found.id, now);
  let number = 100;
  for (const [index, run] of demoRuns().entries()) {
    const runner = runnerOf(index);
    const rerun = isRerun(run, index);
    const ended = new Date(now.getTime() - run.daysAgo * DAY - MINUTE);
    const started = new Date(ended.getTime() - run.minutes * MINUTE);
    const queued = new Date(started.getTime() - run.waitSeconds * SECOND);
    const [created] = await db
      .insert(job)
      .values({
        projectId: found.id,
        issueRef: referenceOf(number++),
        agent: 'claude-code',
        kind: run.kind,
        state: run.outcome === 'succeeded' ? 'succeeded' : 'failed',
        createdAt: queued,
        queuedAt: queued,
        finishedAt: ended,
        cancelRequestedAt: run.cancelRequested === true ? ended : null,
        ...(run.kind === 'answer' || run.kind === 'changes'
          ? { commentUrl: 'https://git.example/comment/1' }
          : {}),
        ...(run.kind === 'changes' ? { pullRequest: 1 } : {}),
      })
      .returning({ id: job.id });
    if (created === undefined) continue;
    if (rerun) await addFailedAttempt(db, created.id, runner, started);
    await db.insert(jobRun).values({
      jobId: created.id,
      attempt: rerun ? 2 : 1,
      runnerName: runner,
      queuedAt: queued,
      startedAt: started,
      leaseExpiresAt: ended,
      sessionId: run.sessionId,
      endedAt: ended,
      outcome: run.outcome,
      failure: run.failure ?? null,
    });
  }
  await addBuildStepEvents(db, found.id);
}
