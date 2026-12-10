import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Database } from '../db/client.ts';
import { usageOverview } from '../overview/query.ts';
import { createTestDatabase } from '../test/postgres.ts';
import { NOW, ago, options, seedSessions } from '../test/sessions.ts';
import { apiCall, session, subAgent } from '../db/schema.ts';
import { listSessions } from './query.ts';
import type { SessionListQuery } from './types.ts';

let db: Database;
let close: () => Promise<void>;

beforeAll(async () => {
  ({ db, close } = await createTestDatabase());
  await seedSessions(db);
});

afterAll(async () => {
  await close();
});

const all: SessionListQuery = { period: 'all', timeZone: 'UTC', limit: 50 };

describe('listSessions', () => {
  it('lists main sessions by last activity, a sub-agent record counting as activity', async () => {
    const list = await listSessions(db, all, options);
    expect(list.sessions.map((row) => row.id)).toEqual([
      'waiting-1',
      'agent-busy',
      'working-1',
      'edge-inactive',
      'old-ended',
    ]);
    expect(list.total).toBe(5);
    const busy = list.sessions[1];
    expect(busy?.firstAt).toBe(ago(90).toISOString());
    expect(busy?.lastAt).toBe(ago(5).toISOString());
  });

  it('applies the state rule at the threshold edges', async () => {
    const { sessions, counts } = await listSessions(db, all, options);
    const states = Object.fromEntries(
      sessions.map((row) => [row.id, row.state]),
    );
    expect(states).toEqual({
      'working-1': 'working',
      'waiting-1': 'waiting',
      'edge-inactive': 'inactive',
      'old-ended': 'inactive',
      'agent-busy': 'working',
    });
    expect(counts).toEqual({ working: 2, waiting: 1, inactive: 2 });
    const shorter = await listSessions(db, all, {
      inactiveAfterMinutes: 1,
      now: NOW,
    });
    expect(shorter.counts).toEqual({ working: 0, waiting: 0, inactive: 5 });
  });

  it('sums the tokens and cost of the whole session, sub-agents included', async () => {
    const { sessions } = await listSessions(db, all, options);
    const byId = new Map(sessions.map((row) => [row.id, row]));
    expect(byId.get('working-1')).toMatchObject({
      title: 'Build the thing',
      project: '/work/app',
      gitBranches: ['main', 'feat/x'],
      tokens: 1_000_020,
      costUsd: 4,
    });
    expect(byId.get('agent-busy')).toMatchObject({
      project: '/work/busy',
      gitBranches: [],
      tokens: 1_100_010,
    });
    expect(byId.get('agent-busy')?.costUsd).toBeCloseTo(1.1);
    expect(byId.get('old-ended')?.costUsd).toBeNull();
    expect(byId.get('waiting-1')).toMatchObject({ tokens: 0, costUsd: 0 });
  });

  it('filters by project, state and period, counting states before the state filter', async () => {
    const app = await listSessions(
      db,
      { ...all, project: '/work/app' },
      options,
    );
    expect(app.sessions.map((row) => row.id)).toEqual([
      'waiting-1',
      'working-1',
    ]);
    expect(app.counts).toEqual({ working: 1, waiting: 1, inactive: 0 });
    const inactive = await listSessions(
      db,
      { ...all, state: 'inactive' },
      options,
    );
    expect(inactive.sessions.map((row) => row.id)).toEqual([
      'edge-inactive',
      'old-ended',
    ]);
    expect(inactive.total).toBe(2);
    expect(inactive.counts).toEqual({ working: 2, waiting: 1, inactive: 2 });
    const week = await listSessions(db, { ...all, period: '7d' }, options);
    expect(week.sessions.map((row) => row.id)).toEqual([
      'waiting-1',
      'agent-busy',
      'working-1',
      'edge-inactive',
    ]);
    expect(week.projects).toEqual([
      { project: '/work/app', name: 'app' },
      { project: '/work/busy', name: 'busy' },
      { project: '/work/lib', name: 'lib' },
    ]);
    const none = await listSessions(
      db,
      { ...all, project: '/work/lib', state: 'waiting' },
      options,
    );
    expect(none).toMatchObject({ sessions: [], total: 0 });
  });

  it('adds up to the overview of the same project over all time', async () => {
    for (const project of ['/work/app', '/work/lib', '/work/busy']) {
      const query = { ...all, project, now: NOW };
      const [{ sessions }, overview] = await Promise.all([
        listSessions(db, query, options),
        usageOverview(db, query),
      ]);
      const { tokens } = overview.totals;
      expect(sessions.reduce((sum, row) => sum + row.tokens, 0)).toBe(
        tokens.input + tokens.cacheWrite + tokens.cacheRead + tokens.output,
      );
      expect(
        sessions.reduce((sum, row) => sum + (row.costUsd ?? 0), 0),
      ).toBeCloseTo(overview.totals.costUsd, 9);
      expect(sessions.filter((row) => row.tokens > 0)).toHaveLength(
        overview.totals.sessions,
      );
    }
  });

  it('pages the inactive sessions only, keeping every working and waiting one', async () => {
    const first = await listSessions(db, { ...all, limit: 1 }, options);
    expect(first.sessions.map((row) => row.id)).toEqual([
      'waiting-1',
      'agent-busy',
      'working-1',
      'edge-inactive',
    ]);
    expect(first.total).toBe(5);
    expect(first.counts).toEqual({ working: 2, waiting: 1, inactive: 2 });
    const second = await listSessions(db, { ...all, limit: 2 }, options);
    expect(second.sessions.map((row) => row.id)).toEqual([
      'waiting-1',
      'agent-busy',
      'working-1',
      'edge-inactive',
      'old-ended',
    ]);
  });

  it('ignores the limit for a working or waiting state', async () => {
    const working = await listSessions(
      db,
      { ...all, state: 'working', limit: 1 },
      options,
    );
    expect(working.sessions.map((row) => row.id)).toEqual([
      'agent-busy',
      'working-1',
    ]);
    expect(working.total).toBe(2);
    const inactive = await listSessions(
      db,
      { ...all, state: 'inactive', limit: 1 },
      options,
    );
    expect(inactive.sessions.map((row) => row.id)).toEqual(['edge-inactive']);
    expect(inactive.total).toBe(2);
  });
});

describe('listSessions thread tokens', () => {
  const threads = async (query: SessionListQuery = all) =>
    Object.fromEntries(
      (await listSessions(db, query, options)).sessions.map((row) => [
        row.id,
        { ...row.threadTokens, tokens: row.tokens },
      ]),
    );

  it('splits a session with main-thread and sub-agent calls, the parts adding up to its tokens', async () => {
    const rows = await threads();
    expect(rows['agent-busy']).toEqual({
      mainThread: 100_000,
      subAgents: 1_000_010,
      tokens: 1_100_010,
    });
    for (const row of Object.values(rows))
      expect(row.mainThread + row.subAgents).toBe(row.tokens);
  });

  it('puts a session without sub-agent calls wholly in the main thread, and one without calls at zero', async () => {
    const rows = await threads();
    expect(rows['working-1']).toEqual({
      mainThread: 1_000_020,
      subAgents: 0,
      tokens: 1_000_020,
    });
    expect(rows['waiting-1']).toEqual({
      mainThread: 0,
      subAgents: 0,
      tokens: 0,
    });
  });

  it('keeps the split of a session whatever the state, project and limit', async () => {
    const full = await threads();
    const busy = await threads({ ...all, project: '/work/busy', limit: 1 });
    expect(busy).toEqual({ 'agent-busy': full['agent-busy'] });
    const working = await threads({ ...all, state: 'working' });
    expect(working['agent-busy']).toEqual(full['agent-busy']);
  });
});

describe('listSessions thread tokens of special sessions', () => {
  let special: Database;
  let closeSpecial: () => Promise<void>;

  beforeAll(async () => {
    ({ db: special, close: closeSpecial } = await createTestDatabase());
    await special.insert(session).values([
      {
        id: 'only-sub',
        project: '/work/sub',
        firstAt: ago(60 * 24 * 30),
        lastAt: ago(10),
      },
      {
        id: 'nested',
        project: '/work/nested',
        agent: 'codex',
        firstAt: ago(60),
        lastAt: ago(5),
      },
    ]);
    await special.insert(subAgent).values([
      { sessionId: 'only-sub', id: 's1' },
      { sessionId: 'nested', id: 'child' },
      { sessionId: 'nested', id: 'grandchild' },
    ]);
    const call = (
      key: string,
      sessionId: string,
      subAgentId: string | null,
      input: number,
    ): typeof apiCall.$inferInsert => ({
      sourcePath: `/synthetic/${sessionId}.jsonl`,
      requestKey: key,
      sessionId,
      subAgentId,
      at: ago(60 * 24 * 30),
      model: 'claude-opus-9',
      inputTokens: input,
      cacheWriteTokens: 0,
      cacheReadTokens: 0,
      outputTokens: 0,
    });
    await special
      .insert(apiCall)
      .values([
        call('k1', 'only-sub', 's1', 700),
        call('k2', 'only-sub', 's1', 50),
        call('k3', 'nested', null, 10),
        call('k4', 'nested', 'child', 20),
        call('k5', 'nested', 'grandchild', 40),
      ]);
  });

  afterAll(async () => {
    await closeSpecial();
  });

  it('counts a session whose only calls are sub-agent calls, older than the period included', async () => {
    const { sessions } = await listSessions(
      special,
      { ...all, period: '7d' },
      options,
    );
    const row = sessions.find((item) => item.id === 'only-sub');
    expect(row?.threadTokens).toEqual({ mainThread: 0, subAgents: 750 });
    expect(row?.tokens).toBe(750);
  });

  it('counts a Codex sub-agent at any depth in the sub-agents', async () => {
    const { sessions } = await listSessions(special, all, options);
    const row = sessions.find((item) => item.id === 'nested');
    expect(row?.threadTokens).toEqual({ mainThread: 10, subAgents: 60 });
  });
});
