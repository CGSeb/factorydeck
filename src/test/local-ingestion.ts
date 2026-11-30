import { execFile } from 'node:child_process';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import { promisify } from 'node:util';
import { eq, inArray } from 'drizzle-orm';
import { sessionsOfHomes } from '../../cli/src/push/logs.ts';
import { pushLogs } from '../demo/push.ts';
import type { Database } from '../db/client.ts';
import {
  account,
  friction,
  frictionDetail,
  ingestFile,
  session,
} from '../db/schema.ts';
import { resolveProjects } from '../ingest/project.ts';

const run = promisify(execFile);

export async function gitProjectRoot(cwd: string): Promise<string | undefined> {
  try {
    const { stdout } = await run(
      'git',
      ['rev-parse', '--path-format=absolute', '--git-common-dir'],
      { cwd, timeout: 10_000 },
    );
    const commonDir = stdout.trim();
    return commonDir === '' ? undefined : dirname(commonDir);
  } catch {
    return undefined;
  }
}

export interface LocalOptions {
  codexFolder?: string;
  home?: string;
  wsl?: boolean;
}

async function senderId(db: Database): Promise<number> {
  const [row] = await db
    .insert(account)
    .values({
      email: 'local-logs@example.test',
      name: 'Local logs',
      passwordHash: 'x',
      role: 'dev',
      createdAt: new Date('2026-01-05T09:00:00Z'),
    })
    .onConflictDoUpdate({ target: account.email, set: { name: 'Local logs' } })
    .returning({ id: account.id });
  return row?.id ?? 0;
}

/**
 * Stores synthetic logs the way the removed local ingestion left them: sessions under the root of
 * their project without a sender, frictions keyed by the log's path and without details. Pages
 * still show data stored that way.
 */
export async function storeAsLocalIngestion(
  db: Database,
  folder: string,
  { codexFolder, home = homedir(), wsl = false }: LocalOptions = {},
): Promise<void> {
  const logs = {
    home,
    claude: folder,
    codex: codexFolder ?? join(folder, 'no-codex-logs'),
  };
  const found = await sessionsOfHomes([logs], wsl);
  const roots = await resolveProjects(
    found.flatMap(({ cwd }) => (cwd === null ? [] : [cwd])),
    [],
    gitProjectRoot,
  );
  const paths = new Map(
    found.flatMap((item) => item.logs.map((log) => [log.fileKey, log.path])),
  );
  await db
    .delete(friction)
    .where(inArray(friction.sourcePath, [...paths.values()]));
  await pushLogs(
    db,
    { ...logs, wsl, remoteOf: (cwd) => (roots.has(cwd) ? null : undefined) },
    { accountId: await senderId(db), machine: 'test-laptop' },
  );
  await asStoredLocally(db, paths);
  for (const item of found) {
    const root = item.cwd === null ? undefined : roots.get(item.cwd);
    const id = item.logs[0]?.sessionId;
    if (root === undefined || id === undefined) continue;
    await db.update(session).set({ project: root }).where(eq(session.id, id));
  }
}

async function asStoredLocally(
  db: Database,
  paths: ReadonlyMap<string, string>,
): Promise<void> {
  for (const [fileKey, path] of paths) {
    const moved = await db
      .update(friction)
      .set({ sourcePath: path })
      .where(eq(friction.sourcePath, fileKey))
      .returning({ id: friction.id });
    if (moved.length === 0) continue;
    await db.delete(frictionDetail).where(
      inArray(
        frictionDetail.frictionId,
        moved.map((row) => row.id),
      ),
    );
  }
  await db
    .delete(ingestFile)
    .where(inArray(ingestFile.fileKey, [...paths.keys()]));
  await db.update(session).set({ sentByAccountId: null, sentByMachine: null });
}
