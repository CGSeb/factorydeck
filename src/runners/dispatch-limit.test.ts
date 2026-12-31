import { sql } from 'drizzle-orm';
import { describe, expect, it, onTestFinished } from 'vitest';
import { createDatabase } from '../db/client.ts';
import { job } from '../db/schema.ts';
import type { AuthHarness } from '../test/auth-app.ts';
import { BUG, dispatchTest, minutes } from '../test/dispatch.ts';
import { removeProjectOnNextJobWrite } from '../test/jobs.ts';
import { postgresUrl } from '../test/postgres-url.ts';
import { databaseUrl } from '../test/postgres.ts';
import { waitForLockWaiter } from '../test/team-status.ts';
import { dispatchProject } from './dispatch.ts';
import { jobStore } from './jobs.ts';

const t = dispatchTest({ fresh: true });

async function autoIssues(): Promise<number[]> {
  return (await t.jobs())
    .filter((row) => row.auto && row.state === 'queued')
    .map((row) => Number(row.issueRef));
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
      .where(sql`${job.issueRef} = '1'`);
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
    let dispatching: Promise<unknown> = Promise.resolve();
    await t.db.transaction(async (tx) => {
      await tx.insert(job).values({
        projectId: t.projectId,
        issueRef: '1',
        agent: 'codex',
        state: 'queued',
        createdBy: t.personId,
        createdAt: minutes(99),
        queuedAt: minutes(99),
      });
      dispatching = dispatchProject(t.db, t.projectId, minutes(100));
      await waitForLockWaiter(tx);
    });
    expect(await dispatching).toBe(1);
    expect(await autoIssues()).toEqual([2]);
    expect((await t.jobs()).filter((row) => row.issueRef === '1')).toEqual([
      expect.objectContaining({ auto: false, createdBy: t.personId }),
    ]);
  });
});

describe("a person's Build during an automatic dispatch", () => {
  const GATE = 7;

  async function lockWaiters(tx: Pick<typeof t.db, 'execute' | 'select'>) {
    await tx.execute(sql`select pg_stat_clear_snapshot()`);
    const [row] = await tx
      .select({ waiting: sql<number>`count(*)::int` })
      .from(sql`pg_stat_activity`)
      .where(sql`wait_event_type = 'Lock' and datname = current_database()`);
    return row?.waiting ?? 0;
  }

  /** The pool of `t.db` holds two connections: the gate and the dispatch take both. */
  async function secondPool() {
    const [row] = await t.db
      .select({ name: sql<string>`current_database()` })
      .from(sql`(select 1) as one`);
    return createDatabase(databaseUrl(postgresUrl(), row?.name ?? ''));
  }

  it('queues its job at once, without a deadlock, and the dispatch skips the issue', async () => {
    await t.setProject({ maxRunning: 1 });
    await t.issue(1);
    await t.issue(2);
    await t.db.execute(sql`
      create function hold_automatic_job() returns trigger
      language plpgsql as $$
      begin
        if new.auto then perform pg_advisory_xact_lock(${sql.raw(String(GATE))}); end if;
        return new;
      end $$`);
    await t.db.execute(sql`
      create trigger hold_automatic_job before insert on ${job}
      for each row execute function hold_automatic_job()`);
    const person = await secondPool();
    onTestFinished(person.close);
    const running: Promise<unknown>[] = [];
    await t.db.transaction(async (tx) => {
      await tx.execute(sql`select pg_advisory_xact_lock(${GATE})`);
      running.push(dispatchProject(t.db, t.projectId, minutes(100)));
      await waitForLockWaiter(tx);
      let built = false;
      const request = { project: 'shop', issue: '1', by: t.personId };
      running.push(
        jobStore(person.db)
          .create(request)
          .finally(() => {
            built = true;
          }),
      );
      while (!built && (await lockWaiters(tx)) < 2) {
        await new Promise((done) => setTimeout(done, 10));
      }
    });
    expect(await Promise.allSettled(running)).toEqual([
      { status: 'fulfilled', value: 1 },
      {
        status: 'fulfilled',
        value: expect.objectContaining({ status: 'created' }) as unknown,
      },
    ]);
    const jobs = await t.jobs();
    expect(new Map(jobs.map((row) => [row.issueRef, row.auto]))).toEqual(
      new Map([
        ['1', false],
        ['2', true],
      ]),
    );
    expect(jobs).toHaveLength(2);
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
