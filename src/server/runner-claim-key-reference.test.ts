import { describe, expect, it } from 'vitest';
import { gitHostIssue, job } from '../db/schema.ts';
import { START } from '../test/auth-app.ts';
import { SHOP, at } from '../test/jobs.ts';
import { runnerRunsTest } from '../test/runner-runs.ts';

const t = runnerRunsTest();

async function keyJob(queuedAt: Date): Promise<number> {
  const [created] = await t.h.db
    .insert(job)
    .values({
      projectId: t.shopId,
      issueRef: 'ENG-7',
      agent: 'claude-code',
      state: 'queued',
      createdAt: START,
      queuedAt,
    })
    .returning({ id: job.id });
  if (created === undefined) throw new Error('Job not created');
  return created.id;
}

describe('POST /api/cli/runner/claim with a key-reference job', () => {
  it('takes the oldest job whatever its reference, with issue only for a number reference', async () => {
    const { token, instance } = await t.runner('laptop', { slots: 2 });
    await t.issue(SHOP, 12);
    await t.h.db.insert(gitHostIssue).values({
      remote: SHOP,
      ref: 'ENG-7',
      number: null,
      title: 'Key ENG-7',
      state: 'open',
      labels: [],
      url: 'https://tracker.example/ENG-7',
      createdAt: START,
      updatedAt: START,
      blockedBy: ['ENG-8'],
    });
    const older = await keyJob(at(1_000));
    const younger = await t.addJob({ issueNumber: 12, queuedAt: at(2_000) });
    t.cli.later(5_000);
    const first = await t.claim(token, { instance });
    expect(first).toMatchObject({
      status: 200,
      body: { run: { jobId: older, reference: 'ENG-7' } },
    });
    expect(first.body).not.toHaveProperty('run.issue');
    expect(await t.claim(token, { instance })).toMatchObject({
      status: 200,
      body: { run: { jobId: younger, issue: 12, reference: '12' } },
    });
    expect((await t.stored(older))?.state).toBe('running');
  });
});
