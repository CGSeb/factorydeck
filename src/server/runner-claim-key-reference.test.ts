import { describe, expect, it } from 'vitest';
import { job } from '../db/schema.ts';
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
  it('skips the key-reference job for a younger number-reference job', async () => {
    const { token, instance } = await t.runner('laptop');
    await t.issue(SHOP, 12);
    const skipped = await keyJob(at(1_000));
    const younger = await t.addJob({ issueNumber: 12, queuedAt: at(2_000) });
    t.cli.later(5_000);
    expect(await t.claim(token, { instance })).toMatchObject({
      status: 200,
      body: { run: { jobId: younger, issue: 12 } },
    });
    expect(await t.claim(token, { instance })).toMatchObject({ status: 204 });
    expect((await t.stored(skipped))?.state).toBe('queued');
  });
});
