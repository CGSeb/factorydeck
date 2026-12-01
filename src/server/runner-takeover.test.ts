import { eq } from 'drizzle-orm';
import { describe, expect, it } from 'vitest';
import { account, job, jobRun, project } from '../db/schema.ts';
import { START } from '../test/auth-app.ts';
import { BEAT, RESTARTED, heartbeatTest } from '../test/runner-heartbeat.ts';

const t = heartbeatTest();

describe('a restarted runner', () => {
  async function seedJobs(id: number) {
    const bob = await t.h.addAccount('bob@example.test', { name: 'Bob' });
    const [shop] = await t.h.db
      .insert(project)
      .values({
        name: 'Shop',
        slug: 'shop',
        remote: 'github.com/example-org/shop',
        createdAt: START,
      })
      .returning({ id: project.id });
    const jobs = [
      { issueNumber: 1 },
      { issueNumber: 2, cancelRequestedBy: t.adaId },
      { issueNumber: 3, cancelRequestedBy: bob },
      { issueNumber: 4, cancelReason: "The project's remote changed" },
      { issueNumber: 5 },
      { issueNumber: 6 },
    ];
    const rows = await t.h.db
      .insert(job)
      .values(
        jobs.map((extra) => ({
          projectId: shop?.id ?? 0,
          agent: 'claude-code',
          state: 'running',
          createdAt: START,
          queuedAt: START,
          cancelRequestedAt:
            'cancelRequestedBy' in extra || 'cancelReason' in extra
              ? START
              : null,
          ...extra,
        })),
      )
      .returning({ id: job.id, issueNumber: job.issueNumber });
    const jobId = (issue: number) =>
      rows.find((row) => row.issueNumber === issue)?.id ?? 0;
    const run = (issue: number, extra = {}) => ({
      jobId: jobId(issue),
      attempt: 1,
      runnerId: id,
      runnerName: 'laptop',
      startedAt: START,
      leaseExpiresAt: START,
      ...extra,
    });
    await t.h.db
      .insert(jobRun)
      .values([
        run(1),
        run(2),
        run(3),
        run(4),
        run(5, { runnerId: null, runnerName: 'other' }),
        run(6, { endedAt: START, outcome: 'idle' }),
      ]);
    await t.h.db.delete(account).where(eq(account.id, bob));
  }

  it('takes over at once, ending its open runs as lost and their jobs failed or cancelled', async () => {
    const token = await t.connect(t.cookie, 'laptop');
    await t.beat(token, BEAT);
    await seedJobs(await t.runnerId());
    t.later(5_000);
    const now = new Date(START.getTime() + 5_000);
    const response = await t.beat(token, {
      ...BEAT,
      instance: RESTARTED,
      version: '2.2.1',
    });
    expect(response.status).toBe(200);
    expect(await t.runners()).toMatchObject([
      {
        instance: RESTARTED,
        version: '2.2.1',
        startedAt: now,
        lastSeenAt: now,
      },
    ]);
    const jobs = await t.h.db
      .select({
        issue: job.issueNumber,
        state: job.state,
        finishedAt: job.finishedAt,
        failure: job.failure,
        endedAt: jobRun.endedAt,
        outcome: jobRun.outcome,
      })
      .from(job)
      .innerJoin(jobRun, eq(jobRun.jobId, job.id))
      .orderBy(job.issueNumber);
    const ended = { finishedAt: now, endedAt: now, outcome: 'lost' };
    expect(jobs).toEqual([
      {
        issue: 1,
        state: 'failed',
        failure: 'Runner laptop was restarted',
        ...ended,
      },
      { issue: 2, state: 'cancelled', failure: 'Cancelled by Ada', ...ended },
      {
        issue: 3,
        state: 'cancelled',
        failure: 'Cancelled by a removed account',
        ...ended,
      },
      {
        issue: 4,
        state: 'cancelled',
        failure: "The project's remote changed",
        ...ended,
      },
      {
        issue: 5,
        state: 'running',
        failure: null,
        finishedAt: null,
        endedAt: null,
        outcome: null,
      },
      {
        issue: 6,
        state: 'running',
        failure: null,
        finishedAt: null,
        endedAt: START,
        outcome: 'idle',
      },
    ]);
  });
});
