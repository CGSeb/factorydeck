import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Database } from '../db/client.ts';
import {
  apiCall,
  closingLine,
  job,
  jobRun,
  project,
  session,
  subAgent,
} from '../db/schema.ts';
import { DEFAULT_CONFIG } from '../roles/config.ts';
import { sessionDetail } from '../sessions/query.ts';
import { createTestDatabase } from '../test/postgres.ts';
import type { FeatureQuery } from './types.ts';
import { featureDetail } from './query.ts';

const NOW = new Date('2026-03-12T15:30:00Z');
const AT = new Date('2026-03-12T10:00:00Z');
const APP = '/work/app';
const LIB = '/work/lib';
const week: FeatureQuery = { period: '7d', timeZone: 'UTC', now: NOW };
const state = { inactiveAfterMinutes: 30, now: NOW };
const context = { config: DEFAULT_CONFIG, state };

let db: Database;
let close: () => Promise<void>;
let request = 0;

function call(sessionId: string, input: number, subAgentId: string | null) {
  request += 1;
  return {
    sourcePath: `/logs/${sessionId}.jsonl`,
    requestKey: `req_${String(request)}`,
    sessionId,
    subAgentId,
    at: AT,
    model: 'gpt-test-1',
    inputTokens: input,
    cacheWriteTokens: 0,
    cacheReadTokens: 0,
    outputTokens: 0,
  };
}

async function codexSession(
  id: string,
  agents: { id: string; description: string; tokens: number }[],
  { root = APP, agent = 'codex' }: { root?: string; agent?: string } = {},
): Promise<void> {
  await db
    .insert(session)
    .values({ id, project: root, agent, title: '', lastAt: AT });
  await db.insert(subAgent).values(
    agents.map((item) => ({
      sessionId: id,
      id: item.id,
      description: item.description,
      firstAt: AT,
    })),
  );
  await db
    .insert(apiCall)
    .values([
      call(id, 1_000, null),
      ...agents.map((item) => call(id, item.tokens, item.id)),
    ]);
}

async function runnerJob(
  root: string,
  issueRef: string,
  sessionId: string,
): Promise<void> {
  const [found] = await db
    .select({ id: project.id })
    .from(project)
    .where(eq(project.slug, root));
  const [created] = await db
    .insert(job)
    .values({
      projectId: found?.id ?? 0,
      issueRef,
      agent: 'codex',
      state: 'succeeded',
      createdAt: AT,
      queuedAt: AT,
      finishedAt: AT,
    })
    .returning({ id: job.id });
  await db.insert(jobRun).values({
    jobId: created?.id ?? 0,
    attempt: 1,
    runnerName: 'box',
    startedAt: AT,
    leaseExpiresAt: AT,
    endedAt: AT,
    outcome: 'succeeded',
    sessionId,
  });
}

const UNNAMED = [
  { id: 'w', description: '/root/worker', tokens: 20_000 },
  { id: 'r', description: '/root/review', tokens: 5_000 },
  { id: 's', description: '/root/ship', tokens: 2_000 },
];

beforeAll(async () => {
  ({ db, close } = await createTestDatabase());
  await codexSession('cx-12', UNNAMED);
  await runnerJob(APP, '12', 'cx-12');
  await codexSession('cx-14', [
    { id: 'w', description: '/root/worker', tokens: 30_000 },
    { id: 'o', description: 'Review #15', tokens: 4_000 },
  ]);
  await runnerJob(APP, '14', 'cx-14');
  await codexSession('cx-16', UNNAMED);
  await runnerJob(APP, '16', 'cx-16');
  await db.insert(closingLine).values({
    sourcePath: '/logs/cx-16.jsonl',
    recordUuid: 'u1',
    sessionId: 'cx-16',
    at: AT,
    position: 0,
    line: 'Work item: #17',
  });
  await codexSession('cx-18', UNNAMED);
  await runnerJob(APP, '18', 'cx-18');
  await runnerJob(APP, '19', 'cx-18');
  await codexSession('cx-20', UNNAMED, { root: LIB });
  await runnerJob(APP, '20', 'cx-20');
  await codexSession('cc-22', UNNAMED, { agent: 'claude-code' });
  await runnerJob(APP, '22', 'cc-22');
});

afterAll(async () => {
  await close();
});

function detailOf(reference: string) {
  return featureDetail(db, { project: APP, reference }, week, context);
}

describe('a Codex session started by a runner job', () => {
  it('counts the whole session on the job issue when no thread names one', async () => {
    const detail = await detailOf('12');
    expect(detail?.sessions).toEqual([
      expect.objectContaining({ id: 'cx-12', tokens: 28_000 }),
    ]);
    expect(detail?.roles.map(({ role, tokens }) => ({ role, tokens }))).toEqual(
      expect.arrayContaining([
        { role: 'unassigned', tokens: 27_000 },
        { role: 'main', tokens: 1_000 },
      ]),
    );
    expect(await detailOf('12')).toEqual(detail);
  });

  it('shows the job issue on the session and on each sub-agent no rule names', async () => {
    const detail = await sessionDetail(db, 'cx-12', state, DEFAULT_CONFIG);
    expect(detail?.workItemReference).toBe('12');
    expect(
      detail?.subAgents.map(({ workItemReference }) => workItemReference),
    ).toEqual(['12', '12', '12']);
  });

  it('leaves a sub-agent that names another issue on that issue', async () => {
    const own = await detailOf('14');
    const other = await detailOf('15');
    expect(own?.sessions).toEqual([
      expect.objectContaining({ id: 'cx-14', tokens: 31_000 }),
    ]);
    expect(other?.sessions).toEqual([
      expect.objectContaining({ id: 'cx-14', tokens: 4_000 }),
    ]);
  });

  it('keeps a Work item line of the session over the job issue', async () => {
    expect((await detailOf('16'))?.sessions).toEqual([]);
    expect((await detailOf('17'))?.sessions).toEqual([
      expect.objectContaining({ id: 'cx-16', tokens: 28_000 }),
    ]);
  });

  it('changes nothing without a reliable match', async () => {
    for (const reference of ['18', '19', '20', '22']) {
      expect((await detailOf(reference))?.sessions ?? []).toEqual([]);
    }
  });
});
