import { eq } from 'drizzle-orm';
import { describe, expect, it } from 'vitest';
import { gitHostIssue, job, jobRun, project } from '../db/schema.ts';
import { START } from '../test/auth-app.ts';
import { NOT_RESPONDING_MS, runnerListTest } from '../test/runner-list.ts';

const r = runnerListTest();
const { t } = r;

const REMOTE = 'github.com/example-org/shop';

interface RunValues {
  reference: string;
  runId?: number;
  startedAt?: Date;
  kind?: 'build' | 'fix' | 'answer' | 'changes';
  state?: string;
  cancelRequestedAt?: Date | null;
  pausedUntil?: Date | null;
}

interface RunnerAnswer {
  id: number;
  name: string;
  busy: number;
  runningJobs: Record<string, unknown>[];
}

function at(ms: number): Date {
  return new Date(START.getTime() + ms);
}

async function projectId(): Promise<number> {
  const [row] = await t.h.db
    .select({ id: project.id })
    .from(project)
    .where(eq(project.slug, 'shop'));
  return row?.id ?? 0;
}

async function addIssue(number: number, title: string): Promise<void> {
  await t.h.db.insert(gitHostIssue).values({
    remote: REMOTE,
    ref: String(number),
    number,
    title,
    state: 'open',
    labels: [],
    url: `https://${REMOTE}/issues/${String(number)}`,
    createdAt: START,
    updatedAt: START,
  });
}

function kindValues(kind: RunValues['kind'] = 'build') {
  return {
    kind,
    commentUrl:
      kind === 'answer' || kind === 'changes'
        ? `https://${REMOTE}/issues/1#issuecomment-1`
        : null,
    pullRequest: kind === 'changes' ? 41 : null,
  };
}

async function addRun(
  runnerId: number,
  values: RunValues,
): Promise<{ jobId: number; runId: number }> {
  const [created] = await t.h.db
    .insert(job)
    .values({
      projectId: await projectId(),
      issueRef: values.reference,
      agent: 'claude-code',
      state: values.state ?? 'running',
      ...kindValues(values.kind),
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
  ).json()) as {
    jobs: Record<string, unknown>[];
  };
  return body.jobs.find((item) => item['id'] === jobId) ?? {};
}

describe('GET /api/runners running jobs', () => {
  it('lists the running jobs of a runner by start time, then run id, with busy equal to their count', async () => {
    const { id } = await r.startRunner('build-box');
    await addIssue(12, 'Add the export button');
    const late = await addRun(id, { reference: '12', startedAt: at(2000) });
    const tied = await addRun(id, {
      reference: '13',
      runId: 902,
      startedAt: at(1000),
      kind: 'answer',
    });
    const first = await addRun(id, {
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
        startedAt: at(2000).toISOString(),
        pausedUntil: null,
        cancelRequested: false,
      },
    ]);
    expect([first.runId, tied.runId]).toEqual([901, 902]);
  });

  it('gives the same project and issue as the jobs list, for a key reference too', async () => {
    const { id } = await r.startRunner('build-box');
    await addIssue(12, 'Add the export button');
    const numbered = await addRun(id, { reference: '12' });
    const keyed = await addRun(id, { reference: 'ENG-123' });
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
    const { runId } = await addRun(id, { reference: '12' });
    expect((await runnerOf(id))?.runningJobs).toHaveLength(1);
    await t.h.db
      .update(jobRun)
      .set({ endedAt: at(5000), outcome: 'lost' })
      .where(eq(jobRun.id, runId));
    expect(await runnerOf(id)).toMatchObject({ busy: 0, runningJobs: [] });
  });

  it('keeps a job whose cancel was requested, whatever its state', async () => {
    const { id } = await r.startRunner('build-box');
    const running = await addRun(id, {
      reference: '12',
      cancelRequestedAt: at(500),
    });
    const ended = await addRun(id, {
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
    const own = await addRun(mine.id, { reference: '12' });
    const other = await addRun(theirs.id, { reference: '13' });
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
    await addRun(id, { reference: '12' });
    await t.h.db.update(jobRun).set({ runnerId: null });
    const answer = await r.list();
    expect(answer.status).toBe(200);
    expect(await runnerOf(id)).toMatchObject({ busy: 0, runningJobs: [] });
  });

  it('keeps the runs of a runner that is not responding', async () => {
    const { id } = await r.startRunner('build-box');
    const { jobId } = await addRun(id, { reference: '12' });
    t.later(NOT_RESPONDING_MS);
    expect(await runnerOf(id)).toMatchObject({
      busy: 1,
      runningJobs: [{ id: jobId }],
    });
  });

  it('gives the pause of a paused run, and null once it resumes', async () => {
    const { id } = await r.startRunner('build-box');
    const until = at(3_600_000);
    const { jobId, runId } = await addRun(id, {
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
