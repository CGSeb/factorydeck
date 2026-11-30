import { join } from 'node:path';
import { asc } from 'drizzle-orm';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { Database } from '../db/client.ts';
import {
  apiCall,
  closingLine,
  friction,
  session,
  userPrompt,
} from '../db/schema.ts';
import {
  keyKind,
  execEnd,
  rolloutPath,
  sessionMeta,
  shellCall,
  taskComplete,
  taskStarted,
  turnContext,
  usageRecord,
  userItem,
  userMessage,
} from '../test/codex-logs.ts';
import { createTestDatabase } from '../test/postgres.ts';
import {
  type Line,
  minute,
  sessionsFolder,
  writeLog,
} from '../test/session-logs.ts';
import { storeAsLocalIngestion } from '../test/local-ingestion.ts';

let db: Database;
let close: () => Promise<void>;
let claude: string;
let codex: string;
let work: string;

beforeEach(async () => {
  ({ db, close } = await createTestDatabase());
  claude = await sessionsFolder();
  codex = join(await sessionsFolder(), 'sessions');
  work = await sessionsFolder();
});

afterEach(async () => {
  await close();
});

async function run(options: { wsl?: boolean } = {}): Promise<void> {
  await storeAsLocalIngestion(db, claude, {
    codexFolder: codex,
    wsl: false,
    ...options,
  });
}

function rootLines(id: string): Line[] {
  return [
    sessionMeta({ id, cwd: work, branch: 'feat/7-export', at: 0 }),
    turnContext(1, 'gpt-test-1'),
    taskStarted(1),
    userMessage(1),
    usageRecord(2, 'resp_1', { input: 50, cached: 20, output: 5 }),
    shellCall(2, 'call_1', ['pnpm', 'test']),
    execEnd(3, 'call_1', ['pnpm', 'test'], 1),
    usageRecord(3, 'resp_2', { input: 10, output: 2 }),
    taskComplete(4, 'Tests fixed.\nWork item: #7 (worker)'),
  ];
}

async function calls(): Promise<
  { key: string; sub: string | null; input: number }[]
> {
  const rows = await db
    .select()
    .from(apiCall)
    .orderBy(asc(apiCall.at), asc(apiCall.requestKey));
  return rows.map((row) => ({
    key: keyKind(row.requestKey),
    sub: row.subAgentId,
    input: row.inputTokens,
  }));
}

describe('Codex ingestion', () => {
  it('stores a root rollout found at any depth as a codex session', async () => {
    await writeLog(rolloutPath(codex, 'codex-a'), rootLines('codex-a'));
    await run();
    const [row] = await db.select().from(session);
    expect(row).toMatchObject({
      id: 'codex-a',
      agent: 'codex',
      project: work,
      cwd: work,
      gitBranch: 'feat/7-export',
      gitBranches: ['feat/7-export'],
      title: '',
      firstAt: new Date(minute(0)),
      lastAt: new Date(minute(4)),
      turnEnded: true,
    });
    expect(await calls()).toEqual([
      { key: 'resp_1', sub: null, input: 30 },
      { key: 'resp_2', sub: null, input: 10 },
    ]);
    expect(await db.select().from(userPrompt)).toHaveLength(1);
    expect((await db.select().from(closingLine)).map((l) => l.line)).toEqual([
      'Work item: #7 (worker)',
    ]);
    expect(await db.select().from(friction)).toEqual([
      expect.objectContaining({
        agent: 'codex',
        kind: 'tool-error',
        category: 'command-failed',
        program: 'pnpm',
        exitCode: 1,
      }),
    ]);
  });

  it('stores an empty branch when the meta has no git, and a turn still open', async () => {
    await writeLog(rolloutPath(codex, 'codex-b'), [
      sessionMeta({ id: 'codex-b', cwd: work }),
      taskStarted(1),
      userItem(1, 'm1'),
      userItem(1, 'm1'),
    ]);
    await run();
    const [row] = await db.select().from(session);
    expect(row).toMatchObject({
      gitBranch: '',
      gitBranches: [],
      turnEnded: false,
    });
    expect(await db.select().from(userPrompt)).toHaveLength(1);
  });

  it('reads a Windows working directory as its WSL path, joining the Claude Code project', async () => {
    await writeLog(rolloutPath(codex, 'codex-f'), [
      sessionMeta({ id: 'codex-f', cwd: 'Q:\\Dev\\demo-app' }),
    ]);
    await writeLog(join(claude, 'p', 'claude-f.jsonl'), [
      {
        type: 'user',
        uuid: 'u1',
        timestamp: minute(0),
        cwd: '/mnt/q/Dev/demo-app',
        message: { role: 'user', content: 'Hello' },
      },
    ]);
    await run({ wsl: true });
    const rows = await db
      .select({
        id: session.id,
        project: session.project,
        agent: session.agent,
      })
      .from(session)
      .orderBy(asc(session.id));
    expect(rows).toEqual([
      { id: 'claude-f', project: '/mnt/q/Dev/demo-app', agent: 'claude-code' },
      { id: 'codex-f', project: '/mnt/q/Dev/demo-app', agent: 'codex' },
    ]);
  });
});
