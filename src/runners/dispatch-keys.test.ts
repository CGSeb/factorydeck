import { describe, expect, it } from 'vitest';
import { BUG, dispatchTest, minutes } from '../test/dispatch.ts';
import { dispatchProject } from './dispatch.ts';

const t = dispatchTest();

async function queued(): Promise<[string, string][]> {
  await dispatchProject(t.db, t.projectId, minutes(100));
  return (await t.jobs())
    .filter((row) => row.auto && row.state === 'queued')
    .map((row) => [row.issueRef, row.kind]);
}

describe('the automatic dispatch of key-reference tickets', () => {
  it('queues a ready ticket by its key, a bug as a fix', async () => {
    await t.issue('ENG-1');
    await t.issue('ENG-2', { labels: ['ready', BUG] });
    expect(await queued()).toEqual([
      ['ENG-1', 'build'],
      ['ENG-2', 'fix'],
    ]);
  });

  it('skips a ticket waiting on an open key', async () => {
    await t.issue('ENG-1', { blockedBy: ['ENG-3'] });
    await t.issue('ENG-3', { labels: ['working'] });
    expect(await queued()).toEqual([]);
  });
});
