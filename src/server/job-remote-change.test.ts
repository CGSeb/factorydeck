import { eq, sql } from 'drizzle-orm';
import { describe, expect, it } from 'vitest';
import { gitHostProject, job, project } from '../db/schema.ts';
import { cancelForRemoteChange } from '../runners/jobs.ts';
import { PROJECT_LOCK } from '../team/remove-project.ts';
import { START } from '../test/auth-app.ts';
import { SHOP, at, jobsTest } from '../test/jobs.ts';
import { waitForLockWaiter } from '../test/team-status.ts';

const t = jobsTest();

function rerun(id: number) {
  return t.send('POST', `/api/jobs/${String(id)}/rerun`, {});
}

describe('changing a project remote', () => {
  it('cancels its queued jobs and asks the runner of its running ones', async () => {
    const queued = await t.addJob({ issueNumber: 1 });
    const running = await t.addJob({
      issueNumber: 2,
      state: 'running',
      cancelRequestedAt: at(10),
      cancelRequestedBy: t.ada.id,
    });
    const ended = await t.addJob({
      issueNumber: 3,
      state: 'failed',
      failure: 'Exit 1',
    });
    const other = await t.addJob({ projectId: t.storeId, issueNumber: 1 });
    t.h.clock = at(60_000);
    const answer = await t.send(
      'PATCH',
      `/api/admin/projects/${String(t.shopId)}`,
      {
        body: { remote: 'https://github.com/owner/new-shop' },
        cookie: t.bob.cookie,
      },
    );
    expect(answer.status).toBe(200);
    expect(await t.stored(queued)).toMatchObject({
      state: 'cancelled',
      finishedAt: at(60_000),
      failure: "The project's remote changed",
      cancelReason: null,
    });
    expect(await t.stored(running)).toMatchObject({
      state: 'running',
      cancelRequestedAt: at(60_000),
      cancelRequestedBy: null,
      cancelReason: "The project's remote changed",
      finishedAt: null,
    });
    expect(await t.stored(ended)).toMatchObject({
      state: 'failed',
      failure: 'Exit 1',
    });
    expect(await t.stored(other)).toMatchObject({ state: 'queued' });
  });

  it('leaves the jobs alone when only the name changes or the remote stays', async () => {
    const queued = await t.addJob({ issueNumber: 1 });
    for (const body of [{ name: 'Shop' }, { remote: `https://${SHOP}` }]) {
      const answer = await t.send(
        'PATCH',
        `/api/admin/projects/${String(t.shopId)}`,
        {
          body,
          cookie: t.bob.cookie,
        },
      );
      expect(answer.status).toBe(200);
    }
    expect(await t.stored(queued)).toMatchObject({
      state: 'queued',
      failure: null,
    });
  });

  it('waits for a change of remote before checking a creation or a Run again', async () => {
    await t.issue(SHOP, 5);
    await t.issue(SHOP, 6);
    const ended = await t.addJob({ issueNumber: 6, state: 'failed' });
    let answers: Promise<unknown[]> = Promise.resolve([]);
    await t.h.db.transaction(async (tx) => {
      await tx.execute(sql`select pg_advisory_xact_lock(${PROJECT_LOCK})`);
      answers = Promise.all([
        t.send('POST', '/api/jobs', { body: { project: 'shop', issue: 5 } }),
        rerun(ended),
      ]);
      await waitForLockWaiter(tx);
      await tx
        .update(project)
        .set({ remote: 'github.com/owner/new-shop' })
        .where(eq(project.id, t.shopId));
      await cancelForRemoteChange(tx, t.shopId, START);
    });
    expect(await answers).toEqual([
      { status: 404, body: { error: 'Issue #5 was not collected' } },
      { status: 404, body: { error: 'Issue #6 was not collected' } },
    ]);
    const queued = await t.h.db
      .select({ id: job.id })
      .from(job)
      .where(eq(job.state, 'queued'));
    expect(queued).toEqual([]);
  });

  it('takes the agent of the project again on Run again', async () => {
    await t.issue(SHOP, 1);
    const id = await t.addJob({
      issueNumber: 1,
      state: 'failed',
      agent: 'codex',
    });
    await t.h.db
      .update(gitHostProject)
      .set({ agent: 'gemini-cli' })
      .where(eq(gitHostProject.remote, SHOP));
    expect(await rerun(id)).toMatchObject({
      status: 200,
      body: { agent: 'gemini-cli' },
    });
  });
});
