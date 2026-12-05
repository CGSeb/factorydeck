import { sql } from 'drizzle-orm';
import { describe, expect, it } from 'vitest';
import { job } from '../db/schema.ts';
import type { AuthHarness } from '../test/auth-app.ts';
import { BUG, dispatchTest, minutes } from '../test/dispatch.ts';
import { removeProjectOnNextJobWrite } from '../test/jobs.ts';
import { dispatchProject } from './dispatch.ts';
import { jobStore } from './jobs.ts';

const t = dispatchTest({ fresh: true });

async function autoIssues(): Promise<number[]> {
  return (await t.jobs())
    .filter((row) => row.auto && row.state === 'queued')
    .map((row) => row.issueNumber);
}

async function dispatch(): Promise<number[]> {
  await dispatchProject(t.db, t.projectId, minutes(100));
  return autoIssues();
}

describe('the limit of an automatic dispatch', () => {
  it('queues at most max_running jobs, then the next once one ends', async () => {
    await t.setProject({ maxRunning: 1 });
    await t.issue(1);
    await t.issue(2);
    expect(await dispatch()).toEqual([1]);
    expect(await dispatch()).toEqual([1]);
    await t.db
      .update(job)
      .set({ state: 'succeeded', finishedAt: minutes(110) })
      .where(sql`${job.issueNumber} = 1`);
    expect(await dispatch()).toEqual([2]);
  });

  it('falls back to parallel_workers, then to 3', async () => {
    for (const number of [1, 2, 3, 4]) await t.issue(number);
    await t.setHost({ parallelWorkers: 2 });
    expect(await dispatch()).toEqual([1, 2]);
    await t.db.delete(job);
    await t.setHost({ parallelWorkers: null });
    expect(await dispatch()).toEqual([1, 2, 3]);
    await t.db.delete(job);
    await t.setHost({ parallelWorkers: 1 });
    await t.setProject({ maxRunning: 2 });
    expect(await dispatch()).toEqual([1, 2]);
  });

  it("does not count a person's jobs", async () => {
    await t.setProject({ maxRunning: 1 });
    await t.issue(1);
    await t.issue(9);
    await t.addJob({ issueNumber: 9, state: 'running' });
    expect(await dispatch()).toEqual([1]);
  });

  it('queues and cancels nothing when the limit was lowered under the running count', async () => {
    await t.issue(1);
    await t.issue(2);
    await t.issue(3);
    await t.addJob({ issueNumber: 1, auto: true, createdBy: null });
    await t.addJob({
      issueNumber: 2,
      auto: true,
      createdBy: null,
      state: 'running',
    });
    await t.setProject({ maxRunning: 1 });
    expect(await dispatchProject(t.db, t.projectId, minutes(100))).toBe(0);
    expect((await t.jobs()).map((row) => row.state)).toEqual([
      'queued',
      'running',
    ]);
  });

  it('counts an automatic job run again, which stays automatic', async () => {
    await t.setProject({ maxRunning: 1 });
    await t.issue(1);
    await t.issue(2);
    const id = await t.addJob({
      issueNumber: 1,
      auto: true,
      createdBy: null,
      state: 'failed',
      finishedAt: minutes(5),
    });
    const rerun = await jobStore(t.db, () => minutes(50)).rerun(id);
    expect(rerun.status).toBe('queued');
    expect((await t.jobs())[0]).toMatchObject({
      auto: true,
      createdBy: null,
      state: 'queued',
    });
    expect(await dispatchProject(t.db, t.projectId, minutes(100))).toBe(0);
  });
});

describe('the order of an automatic dispatch', () => {
  it('sorts features and bugs together by title in code-unit order, then by number', async () => {
    await t.setProject({ maxRunning: 5 });
    await t.issue(5, { title: 'alpha' });
    await t.issue(4, { title: 'beta', labels: ['ready', BUG] });
    await t.issue(3, { title: 'Beta', labels: ['ready', BUG] });
    await t.issue(2, { title: 'beta' });
    await t.issue(1, { title: 'Zed' });
    expect(await dispatch()).toEqual([3, 1, 5, 2, 4]);
  });

  it('takes the first ones up to the limit', async () => {
    await t.setProject({ maxRunning: 2 });
    await t.issue(5, { title: 'alpha' });
    await t.issue(3, { title: 'Beta', labels: ['ready', BUG] });
    await t.issue(1, { title: 'Zed' });
    expect(await dispatch()).toEqual([3, 1]);
  });
});

describe('concurrent automatic dispatches', () => {
  it('never go over the limit together', async () => {
    await t.setProject({ maxRunning: 2 });
    for (const number of [1, 2, 3, 4]) await t.issue(number);
    await t.db.execute(sql`
      create function slow_job_write() returns trigger
      language plpgsql as $$
      begin
        perform pg_sleep(0.1);
        return new;
      end $$`);
    await t.db.execute(sql`
      create trigger slow_job_write before insert on ${job}
      for each row execute function slow_job_write()`);
    const counts = await Promise.all([
      dispatchProject(t.db, t.projectId, minutes(100)),
      dispatchProject(t.db, t.projectId, minutes(100)),
    ]);
    expect(counts.toSorted((a, b) => a - b)).toEqual([0, 2]);
    expect(await autoIssues()).toEqual([1, 2]);
  });

  it("skip an issue a person's Build queued meanwhile and take the next", async () => {
    await t.setProject({ maxRunning: 1 });
    await t.issue(1);
    await t.issue(2);
    let release = (): void => undefined;
    const held = new Promise<void>((resolve) => {
      release = resolve;
    });
    let inserted = (): void => undefined;
    const written = new Promise<void>((resolve) => {
      inserted = resolve;
    });
    const person = t.db.transaction(async (tx) => {
      await tx.insert(job).values({
        projectId: t.projectId,
        issueNumber: 1,
        agent: 'codex',
        state: 'queued',
        createdBy: t.personId,
        createdAt: minutes(99),
        queuedAt: minutes(99),
      });
      inserted();
      await held;
    });
    await written;
    const dispatching = dispatchProject(t.db, t.projectId, minutes(100));
    await new Promise((resolve) => setTimeout(resolve, 200));
    release();
    await person;
    expect(await dispatching).toBe(1);
    expect(await autoIssues()).toEqual([2]);
    expect((await t.jobs()).filter((row) => row.issueNumber === 1)).toEqual([
      expect.objectContaining({ auto: false, createdBy: t.personId }),
    ]);
  });
});

describe('a failed automatic dispatch', () => {
  it('writes nothing', async () => {
    await t.issue(1);
    await t.issue(2);
    await t.db.execute(sql`
      create function refuse_second_job() returns trigger
      language plpgsql as $$
      begin
        if new.issue_number = 2 then raise exception 'unreachable'; end if;
        return new;
      end $$`);
    await t.db.execute(sql`
      create trigger refuse_second_job before insert on ${job}
      for each row execute function refuse_second_job()`);
    await expect(
      dispatchProject(t.db, t.projectId, minutes(100)),
    ).rejects.toThrow('Failed query: insert into "job"');
    expect(await t.jobs()).toEqual([]);
  });

  it('writes nothing for a project removed during its dispatch', async () => {
    await t.issue(1);
    await removeProjectOnNextJobWrite({ db: t.db } as AuthHarness);
    await dispatchProject(t.db, t.projectId, minutes(100));
    expect(await t.jobs()).toEqual([]);
  });

  it('writes nothing for a project already removed', async () => {
    await t.issue(1);
    expect(await dispatchProject(t.db, t.projectId + 1000, minutes(1))).toBe(0);
    expect(await t.jobs()).toEqual([]);
  });
});
