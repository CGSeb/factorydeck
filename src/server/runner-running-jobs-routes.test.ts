import { eq } from 'drizzle-orm';
import { describe, expect, it } from 'vitest';
import { gitHostIssue, gitHostProject, jobRun } from '../db/schema.ts';
import { NOT_RESPONDING_MS, runnerListTest } from '../test/runner-list.ts';
import {
  REMOTE,
  addIssue,
  addRun,
  at,
  type RunnerAnswer,
} from '../test/runner-running-jobs.ts';

const r = runnerListTest();
const { t } = r;

async function runners(): Promise<RunnerAnswer[]> {
  const body = (await (await r.list()).json()) as { runners: RunnerAnswer[] };
  return body.runners;
}

async function runnerOf(id: number): Promise<RunnerAnswer | undefined> {
  return (await runners()).find((item) => item.id === id);
}

async function listedJob(jobId: number): Promise<Record<string, unknown>> {
  const body = (await (
    await t.get('/api/jobs', { cookie: t.cookie })
  ).json()) as { jobs: Record<string, unknown>[] };
  return body.jobs.find((item) => item['id'] === jobId) ?? {};
}

describe('GET /api/runners running jobs', () => {
  it('carries the issue kind and the pull request of each job as the jobs list does', async () => {
    const { id } = await r.startRunner('build-box');
    await t.h.db
      .insert(gitHostProject)
      .values({ remote: REMOTE, bugLabel: 'bug' })
      .onConflictDoUpdate({
        target: gitHostProject.remote,
        set: { bugLabel: 'bug' },
      });
    await addIssue(t, 21, 'A bug', ['spec', ' Bug ']);
    await addIssue(t, 22, 'A feature', ['spec']);
    await addIssue(t, 24, 'Another feature', ['spec']);
    await addIssue(t, 25, 'A third feature', ['spec']);
    const onBug = await addRun(t, id, { reference: '21', kind: 'answer' });
    const onFeature = await addRun(t, id, {
      reference: '22',
      kind: 'answer',
      startedAt: at(1000),
    });
    const changes = await addRun(t, id, {
      reference: '24',
      kind: 'changes',
      pullRequest: 57,
      startedAt: at(2000),
    });
    const build = await addRun(t, id, {
      reference: '25',
      startedAt: at(3000),
    });
    const missing = await addRun(t, id, {
      reference: '23',
      kind: 'answer',
      startedAt: at(4000),
    });
    const items = (await runnerOf(id))?.runningJobs ?? [];
    expect(
      items.map((item) => [item['id'], item['issueKind'], item['pullRequest']]),
    ).toEqual([
      [onBug.jobId, 'bug', null],
      [onFeature.jobId, 'feature', null],
      [changes.jobId, 'feature', 57],
      [build.jobId, 'feature', null],
      [missing.jobId, null, null],
    ]);
    for (const item of items) {
      const listed = await listedJob(item['id'] as number);
      expect(item['issueKind']).toBe(listed['issueKind']);
      expect(item['pullRequest']).toBe(listed['pullRequest']);
    }
    await t.h.db
      .update(gitHostIssue)
      .set({ labels: [] })
      .where(eq(gitHostIssue.ref, '21'));
    expect((await runnerOf(id))?.runningJobs[0]?.['issueKind']).toBe('feature');
  });

  it('lists the running jobs of a runner by start time, then run id, with busy equal to their count', async () => {
    const { id } = await r.startRunner('build-box');
    await addIssue(t, 12, 'Add the export button');
    const late = await addRun(t, id, { reference: '12', startedAt: at(2000) });
    const tied = await addRun(t, id, {
      reference: '13',
      runId: 902,
      startedAt: at(1000),
      kind: 'answer',
    });
    const first = await addRun(t, id, {
      reference: '14',
      runId: 901,
      startedAt: at(1000),
      kind: 'fix',
    });
    const runner = await runnerOf(id);
    expect(runner?.busy).toBe(3);
    expect(runner?.runningJobs).toEqual([
      {
        id: first.jobId,
        runId: first.runId,
        kind: 'fix',
        project: 'shop',
        projectName: 'Shop',
        issue: { number: 14, reference: '14', title: null },
        issueKind: null,
        pullRequest: null,
        startedAt: at(1000).toISOString(),
        pausedUntil: null,
        cancelRequested: false,
      },
      {
        id: tied.jobId,
        runId: tied.runId,
        kind: 'answer',
        project: 'shop',
        projectName: 'Shop',
        issue: { number: 13, reference: '13', title: null },
        issueKind: null,
        pullRequest: null,
        startedAt: at(1000).toISOString(),
        pausedUntil: null,
        cancelRequested: false,
      },
      {
        id: late.jobId,
        runId: late.runId,
        kind: 'build',
        project: 'shop',
        projectName: 'Shop',
        issue: { number: 12, reference: '12', title: 'Add the export button' },
        issueKind: 'feature',
        pullRequest: null,
        startedAt: at(2000).toISOString(),
        pausedUntil: null,
        cancelRequested: false,
      },
    ]);
    expect([first.runId, tied.runId]).toEqual([901, 902]);
  });

  it('gives the same project and issue as the jobs list, for a key reference too', async () => {
    const { id } = await r.startRunner('build-box');
    await addIssue(t, 12, 'Add the export button');
    const numbered = await addRun(t, id, { reference: '12' });
    const keyed = await addRun(t, id, { reference: 'ENG-123' });
    const [first, second] = (await runnerOf(id))?.runningJobs ?? [];
    for (const [item, jobId] of [
      [first, numbered.jobId],
      [second, keyed.jobId],
    ] as const) {
      const listed = await listedJob(jobId);
      expect(item?.['project']).toBe(listed['project']);
      expect(item?.['projectName']).toBe(listed['projectName']);
      expect(item?.['issue']).toEqual(listed['issue']);
    }
    expect(second?.['issue']).toEqual({
      number: null,
      reference: 'ENG-123',
      title: null,
    });
    expect(first?.['runId']).toBe(numbered.runId);
  });

  it('answers an empty list for an idle runner and drops a run once it ended', async () => {
    const { id } = await r.startRunner('build-box');
    expect(await runnerOf(id)).toMatchObject({ busy: 0, runningJobs: [] });
    const { runId } = await addRun(t, id, { reference: '12' });
    expect((await runnerOf(id))?.runningJobs).toHaveLength(1);
    await t.h.db
      .update(jobRun)
      .set({ endedAt: at(5000), outcome: 'lost' })
      .where(eq(jobRun.id, runId));
    expect(await runnerOf(id)).toMatchObject({ busy: 0, runningJobs: [] });
  });

  it('keeps a job whose cancel was requested, whatever its state', async () => {
    const { id } = await r.startRunner('build-box');
    const running = await addRun(t, id, {
      reference: '12',
      cancelRequestedAt: at(500),
    });
    const ended = await addRun(t, id, {
      reference: '13',
      state: 'cancelled',
      cancelRequestedAt: at(500),
      startedAt: at(1000),
    });
    const runner = await runnerOf(id);
    expect(runner?.busy).toBe(2);
    expect(
      runner?.runningJobs.map((item) => [item['id'], item['cancelRequested']]),
    ).toEqual([
      [running.jobId, true],
      [ended.jobId, true],
    ]);
    expect((await listedJob(running.jobId))['cancelRequested']).toBe(true);
  });

  it('maps each run by runner id, never by name', async () => {
    const mine = await r.startRunner('laptop');
    const theirs = await r.startRunner('laptop', r.managerCookie);
    const own = await addRun(t, mine.id, { reference: '12' });
    const other = await addRun(t, theirs.id, { reference: '13' });
    const listed = await runners();
    expect(listed.map((item) => item.name)).toEqual(['laptop', 'laptop']);
    expect(await runnerOf(mine.id)).toMatchObject({
      busy: 1,
      runningJobs: [{ id: own.jobId }],
    });
    expect(await runnerOf(theirs.id)).toMatchObject({
      busy: 1,
      runningJobs: [{ id: other.jobId }],
    });
  });

  it('lists a run of a deleted runner under no runner', async () => {
    const { id } = await r.startRunner('build-box');
    await addRun(t, id, { reference: '12' });
    await t.h.db.update(jobRun).set({ runnerId: null });
    const answer = await r.list();
    expect(answer.status).toBe(200);
    expect(await runnerOf(id)).toMatchObject({ busy: 0, runningJobs: [] });
  });

  it('keeps the runs of a runner that is not responding', async () => {
    const { id } = await r.startRunner('build-box');
    const { jobId } = await addRun(t, id, { reference: '12' });
    t.later(NOT_RESPONDING_MS);
    expect(await runnerOf(id)).toMatchObject({
      busy: 1,
      runningJobs: [{ id: jobId }],
    });
  });

  it('gives the pause of a paused run, and null once it resumes', async () => {
    const { id } = await r.startRunner('build-box');
    const until = at(3_600_000);
    const { jobId, runId } = await addRun(t, id, {
      reference: '12',
      pausedUntil: until,
    });
    expect((await runnerOf(id))?.runningJobs[0]?.['pausedUntil']).toBe(
      until.toISOString(),
    );
    expect((await listedJob(jobId))['pausedUntil']).toBe(until.toISOString());
    await t.h.db
      .update(jobRun)
      .set({ pausedUntil: null })
      .where(eq(jobRun.id, runId));
    expect((await runnerOf(id))?.runningJobs[0]?.['pausedUntil']).toBeNull();
  });
});
