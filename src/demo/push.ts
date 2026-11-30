import { homedir } from 'node:os';
import { isAbsolute, relative } from 'node:path';
import { collectSteps, packBatch } from '../../cli/src/push/batches.ts';
import { sessionsOfHomes } from '../../cli/src/push/logs.ts';
import type { Cursor } from '../../cli/src/push/read-log.ts';
import { checkBatch } from '../cli-ingest/batch-schema.ts';
import { type BatchCounts, PARSER_VERSION } from '../cli-ingest/batch.ts';
import { type Sender, storeBatch } from '../cli-ingest/store-batch.ts';
import type { Database } from '../db/client.ts';
import { DEMO_PROJECTS } from './projects.ts';
import { demoProjectRoot } from './sessions.ts';

export const DEMO_MACHINE = 'demo-laptop';

export interface DemoFolders {
  claude: string;
  codex: string;
  projects: string;
}

export interface SentLogs {
  home: string;
  claude: string;
  codex: string;
  wsl: boolean;
  remoteOf: (cwd: string) => string | null | undefined;
}

function demoRemoteOf(projects: string, cwd: string): string | undefined {
  const demo = DEMO_PROJECTS.find(({ folder }) => {
    const path = relative(demoProjectRoot(projects, folder), cwd);
    return !path.startsWith('..') && !isAbsolute(path);
  });
  return demo === undefined ? undefined : `https://${demo.remote}`;
}

async function cursorsOf(logs: SentLogs): Promise<Cursor[]> {
  const sessions = await sessionsOfHomes([logs], logs.wsl);
  return sessions.flatMap((session) => {
    const remote =
      session.cwd === null ? undefined : logs.remoteOf(session.cwd);
    if (remote === undefined) return [];
    return session.logs.map((log) => ({
      log,
      remote,
      from: 0,
      readerState: null,
      parserVersion: PARSER_VERSION,
      done: false,
    }));
  });
}

async function storeSteps(
  db: Database,
  threads: unknown[],
  sender: Sender,
): Promise<number> {
  const checked = checkBatch({ parserVersion: PARSER_VERSION, threads });
  if (checked.status !== 'ok') {
    throw new Error(`Invalid demo batch: ${JSON.stringify(checked)}`);
  }
  const stored = await storeBatch(db, checked.batch, sender);
  if (stored.status !== 'stored') {
    throw new Error(`Demo batch not stored: ${stored.status}`);
  }
  return stored.apiCalls;
}

export async function pushLogs(
  db: Database,
  logs: SentLogs,
  sender: Sender,
): Promise<Omit<BatchCounts, 'threads'>> {
  const cursors = await cursorsOf(logs);
  const sessions = new Set<string>();
  let apiCalls = 0;
  for (;;) {
    const built = await collectSteps(cursors, () => undefined);
    if (built.length === 0) break;
    const { steps } = packBatch(built);
    apiCalls += await storeSteps(
      db,
      steps.map((step) => step.thread),
      sender,
    );
    for (const { cursor, thread, parserVersion, end } of steps) {
      cursor.from = thread.readTo;
      cursor.readerState = thread.readerState;
      cursor.parserVersion = parserVersion;
      cursor.done = end >= cursor.log.size;
      sessions.add(`${thread.agent}/${thread.sessionId}`);
    }
  }
  return { sessions: sessions.size, apiCalls };
}

export async function pushDemoSessions(
  db: Database,
  { claude, codex, projects }: DemoFolders,
  accountId: number,
): Promise<Omit<BatchCounts, 'threads'>> {
  return pushLogs(
    db,
    {
      home: homedir(),
      claude,
      codex,
      wsl: false,
      remoteOf: (cwd) => demoRemoteOf(projects, cwd),
    },
    { accountId, machine: DEMO_MACHINE },
  );
}
