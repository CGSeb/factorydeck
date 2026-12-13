import { eq } from 'drizzle-orm';
import { describe, expect, it } from 'vitest';
import { gitHostProject } from '../db/schema.ts';
import { SHOP } from '../test/jobs.ts';
import { runnerRunsTest } from '../test/runner-runs.ts';
import { addWebhook, deliveriesOf } from '../test/webhooks.ts';

const t = runnerRunsTest();

async function failedJob(
  failure: string | null,
  values: { auto?: boolean } = {},
): Promise<{ id: number; run: number }> {
  const { token, instance } = await t.runner('laptop');
  const id = await t.addJob({ issueNumber: 12, ...values });
  const answer = await t.claim(token, { instance });
  const run = (answer.body as { run: { id: number } }).run.id;
  await t.complete(token, run, { outcome: 'failed', exitCode: 1, failure });
  return { id, run };
}

async function messages(): Promise<unknown[]> {
  return (await deliveriesOf(t.h.db)).map((row) => row.message);
}

describe('the job-failed message', () => {
  it('names the issue without a title and links its feature page when it was not collected', async () => {
    await addWebhook(t.h.db, t.shopId, { events: ['job-failed'] });
    const { id } = await failedJob(null);
    expect(await messages()).toMatchObject([
      {
        title: 'Build failed · #12',
        lines: ['No reason given.', 'Run 1 on laptop'],
        links: [
          { label: 'Open the job', path: `/jobs/${String(id)}` },
          { label: 'Open the issue', path: '/features/12?project=shop' },
        ],
        data: { issue: { reference: '12', title: null }, failure: null },
      },
    ]);
  });

  it('links the bug page of a bug, and marks an automatic job', async () => {
    await t.h.db
      .update(gitHostProject)
      .set({ bugLabel: 'bug' })
      .where(eq(gitHostProject.remote, SHOP));
    await t.issue(SHOP, 12, { title: 'Crash on save', labels: ['Bug'] });
    await addWebhook(t.h.db, t.shopId, { events: ['job-failed'] });
    await failedJob('Tests failed', { auto: true });
    expect(await messages()).toMatchObject([
      {
        title: 'Build failed · #12 Crash on save',
        links: [
          { label: 'Open the job' },
          { label: 'Open the issue', path: '/bugs/12?project=shop' },
        ],
        data: { automatic: true },
      },
    ]);
  });

  it('queues an issue title and a failure too long for a message, cut', async () => {
    const title = 'T'.repeat(250);
    await t.issue(SHOP, 12, { title });
    await addWebhook(t.h.db, t.shopId, { events: ['job-failed'] });
    await failedJob('F'.repeat(800));
    const [message] = (await messages()) as {
      title: string;
      lines: string[];
      data: { issue: { title: string }; failure: string };
    }[];
    expect(message?.title).toBe(`Build failed · #12 ${'T'.repeat(180)}…`);
    expect(message?.title).toHaveLength(200);
    expect(message?.lines[0]).toBe('F'.repeat(500));
    expect(message?.data.issue.title).toBe(`${'T'.repeat(199)}…`);
    expect(message?.data.failure).toBe('F'.repeat(500));
  });

  it('queues nothing for a webhook turned off, without job-failed, or of another project', async () => {
    await addWebhook(t.h.db, t.shopId, {
      events: ['job-failed'],
      enabled: false,
    });
    await addWebhook(t.h.db, t.shopId, { events: ['merged', 'waiting'] });
    await addWebhook(t.h.db, t.storeId, { events: ['job-failed'] });
    await failedJob('Tests failed');
    expect(await deliveriesOf(t.h.db)).toEqual([]);
  });
});
