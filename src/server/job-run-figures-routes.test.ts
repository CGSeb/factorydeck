import { describe, expect, it } from 'vitest';
import { apiCall, session } from '../db/schema.ts';
import { at, jobsTest } from '../test/jobs.ts';

const t = jobsTest();

describe('GET /api/jobs/<id> run figures', () => {
  it('gives each run the time it waited and the tokens of its session, null without them', async () => {
    const id = await t.addJob({ issueNumber: 3, state: 'failed' });
    await t.h.db.insert(session).values([{ id: 'stored' }, { id: 'quiet' }]);
    await t.h.db.insert(apiCall).values({
      sourcePath: '/logs/stored.jsonl',
      requestKey: 'req_1',
      sessionId: 'stored',
      at: at(0),
      model: 'claude-sonnet-4-5',
      inputTokens: 1000,
      cacheWriteTokens: 20,
      cacheReadTokens: 300,
      outputTokens: 4,
    });
    const common = { endedAt: at(500), outcome: 'succeeded' };
    await t.addRun(id, {
      ...common,
      attempt: 1,
      startedAt: at(100),
      queuedAt: at(40),
      sessionId: 'stored',
    });
    await t.addRun(id, {
      ...common,
      attempt: 2,
      startedAt: at(100),
      queuedAt: at(160),
      sessionId: 'quiet',
    });
    await t.addRun(id, {
      ...common,
      attempt: 3,
      startedAt: at(100),
      sessionId: 'unknown',
    });
    await t.addRun(id, { ...common, attempt: 4, startedAt: at(100) });
    const answer = await t.send('GET', `/api/jobs/${String(id)}`);
    const { runs } = answer.body as {
      runs: { waitedMs: number | null; tokens: number | null }[];
    };
    expect(runs.map(({ waitedMs, tokens }) => ({ waitedMs, tokens }))).toEqual([
      { waitedMs: 60, tokens: 1324 },
      { waitedMs: 0, tokens: 0 },
      { waitedMs: null, tokens: null },
      { waitedMs: null, tokens: null },
    ]);
  });
});
