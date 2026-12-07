import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Database } from '../db/client.ts';
import { gitHostIssue, job, jobRun, project } from '../db/schema.ts';
import { listFeatures } from '../features/query.ts';
import { DEFAULT_CONFIG } from '../roles/config.ts';
import { autonomyStats } from '../stats/autonomy.ts';
import { jobStats } from '../stats/jobs.ts';
import { APP, ago, seedCollectedIssues } from '../test/collected-issues.ts';
import { createTestDatabase, testRemote } from '../test/postgres.ts';
import { jobDetail } from './job-read.ts';
import { listJobs } from './job-list.ts';

const NOW = new Date();

let db: Database;
let close: () => Promise<void>;
let projectId: number;

async function addJob(
  issueRef: string,
  state: string,
  ended: boolean,
): Promise<number> {
  const [created] = await db
    .insert(job)
    .values({
      projectId,
      issueRef,
      agent: 'claude-code',
      state,
      createdAt: ago(3),
      queuedAt: ago(3),
      finishedAt: ended ? ago(2) : null,
    })
    .returning({ id: job.id });
  const id = created?.id ?? 0;
  await db.insert(jobRun).values({
    jobId: id,
    attempt: 1,
    runnerName: 'box',
    startedAt: ago(2.5),
    leaseExpiresAt: ago(2),
    endedAt: ended ? ago(2) : null,
    outcome: ended ? state : null,
  });
  return id;
}

async function answers() {
  const period = { period: 'all', timeZone: 'UTC', now: NOW } as const;
  return {
    features: await listFeatures(db, period, DEFAULT_CONFIG),
    jobs: await listJobs(db, { project: undefined, state: undefined }, NOW),
    stats: await jobStats(db, period),
    autonomy: await autonomyStats(db, period),
  };
}

beforeAll(async () => {
  ({ db, close } = await createTestDatabase());
  await seedCollectedIssues(db);
  const [found] = await db
    .select({ id: project.id })
    .from(project)
    .where(eq(project.remote, testRemote(APP)));
  if (found === undefined) throw new Error('No project for the app');
  projectId = found.id;
  await addJob('1', 'succeeded', true);
  await addJob('2', 'running', false);
});

afterAll(async () => {
  await close();
});

describe('a key reference stored beside number references', () => {
  it('is left out of the feature, job and stats answers', async () => {
    const before = await answers();
    expect(before.features.rows.length).toBeGreaterThan(0);
    expect(before.jobs.jobs.map((row) => row.issue.number)).toEqual([2, 1]);
    await db.insert(gitHostIssue).values(
      ['ENG-7', 'ENG-8'].map((ref, index) => ({
        remote: testRemote(APP),
        ref,
        number: null,
        title: `Key ${ref}`,
        state: index === 0 ? 'open' : 'closed',
        labels: [],
        url: `https://tracker.example/${ref}`,
        createdAt: ago(10),
        closedAt: index === 0 ? null : ago(1),
        updatedAt: ago(1),
        blockedBy: index === 0 ? ['ENG-8'] : [],
      })),
    );
    const keyJobs = [
      await addJob('ENG-7', 'failed', true),
      await addJob('ENG-8', 'running', false),
    ];
    expect(await answers()).toEqual(before);
    for (const id of keyJobs) {
      expect(await jobDetail(db, id, NOW)).toBeUndefined();
    }
  });
});
