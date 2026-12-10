import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Database } from '../db/client.ts';
import { gitHostIssue, job, jobRun, project } from '../db/schema.ts';
import { featureDetail, listFeatures } from '../features/query.ts';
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
  it('shows in the feature, job and stats answers with no number', async () => {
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
    const after = await answers();
    const keyRows = after.features.rows.filter((row) => row.number === null);
    expect(
      keyRows
        .map(({ reference, issue, blockedBy, job, failedJobs }) => ({
          reference,
          issue,
          blockedBy,
          job: job?.state ?? null,
          failedJobs,
        }))
        .sort((a, b) => a.reference.localeCompare(b.reference)),
    ).toEqual([
      {
        reference: 'ENG-7',
        issue: {
          status: 'found',
          title: 'Key ENG-7',
          url: 'https://tracker.example/ENG-7',
        },
        blockedBy: [
          {
            number: null,
            reference: 'ENG-8',
            title: 'Key ENG-8',
            state: 'closed',
            stage: 'closed',
            kind: 'feature',
            job: {
              id: keyJobs[1],
              state: 'running',
              cancelRequested: false,
              kind: 'build',
              pausedUntil: null,
            },
            waitingOn: [],
          },
        ],
        job: null,
        failedJobs: 1,
      },
      {
        reference: 'ENG-8',
        issue: {
          status: 'found',
          title: 'Key ENG-8',
          url: 'https://tracker.example/ENG-8',
        },
        blockedBy: [],
        job: 'running',
        failedJobs: 0,
      },
    ]);
    expect(after.features.rows).toHaveLength(before.features.rows.length + 2);
    expect(
      after.jobs.jobs.map(({ issue }) => [issue.number, issue.reference]),
    ).toEqual([
      [null, 'ENG-8'],
      [2, '2'],
      [null, 'ENG-7'],
      [1, '1'],
    ]);
    expect(after.jobs.counts.all).toBe(before.jobs.counts.all + 2);
    expect(after.stats.current.failed).toBe(before.stats.current.failed + 1);
    const [running, failed] = keyJobs.reverse();
    expect((await jobDetail(db, running ?? 0, NOW))?.job.issue).toEqual({
      number: null,
      reference: 'ENG-8',
      title: 'Key ENG-8',
    });
    expect((await jobDetail(db, failed ?? 0, NOW))?.job.issue).toEqual({
      number: null,
      reference: 'ENG-7',
      title: 'Key ENG-7',
    });
  });

  it('opens the issue page of a key with a job, and names the keys a queued number or key job waits on', async () => {
    await db.insert(gitHostIssue).values(
      ['ENG-10', 'ENG-11'].map((ref, index) => ({
        remote: testRemote(APP),
        ref,
        number: null,
        title: `Key ${ref}`,
        state: 'open',
        labels: [],
        url: `https://tracker.example/${ref}`,
        createdAt: ago(10),
        updatedAt: ago(1),
        blockedBy: index === 0 ? ['ENG-11'] : [],
      })),
    );
    const [queued] = await db
      .insert(job)
      .values({
        projectId,
        issueRef: 'ENG-10',
        agent: 'claude-code',
        state: 'queued',
        createdAt: ago(1),
        queuedAt: ago(1),
      })
      .returning({ id: job.id });
    const keyHeld = await jobDetail(db, queued?.id ?? 0, NOW);
    expect(keyHeld?.job.waitingOn).toEqual([]);
    expect(keyHeld?.job.waitingOnReferences).toEqual(['ENG-11']);
    await db.insert(gitHostIssue).values({
      remote: testRemote(APP),
      ref: '20',
      number: 20,
      title: 'Number 20',
      state: 'open',
      labels: [],
      url: 'https://tracker.example/20',
      createdAt: ago(10),
      updatedAt: ago(1),
      blockedBy: ['ENG-11'],
    });
    const [numbered] = await db
      .insert(job)
      .values({
        projectId,
        issueRef: '20',
        agent: 'claude-code',
        state: 'queued',
        createdAt: ago(1),
        queuedAt: ago(1),
      })
      .returning({ id: job.id });
    const held = await jobDetail(db, numbered?.id ?? 0, NOW);
    expect(held?.job.waitingOn).toEqual([]);
    expect(held?.job.waitingOnReferences).toEqual(['ENG-11']);
    await addJob('ENG-12', 'failed', true);
    const context = {
      config: DEFAULT_CONFIG,
      state: { inactiveAfterMinutes: 30, now: NOW },
    };
    const period = { period: 'all', timeZone: 'UTC', now: NOW } as const;
    const detail = await featureDetail(
      db,
      { project: APP, reference: 'ENG-12' },
      period,
      context,
    );
    expect(detail).toMatchObject({
      project: APP,
      number: null,
      reference: 'ENG-12',
      issue: { status: 'not-collected' },
    });
    expect(detail?.jobs.map((line) => line.state)).toEqual(['failed']);
    expect(
      await featureDetail(
        db,
        { project: APP, reference: 'ENG-99' },
        period,
        context,
      ),
    ).toBeUndefined();
  });
});
