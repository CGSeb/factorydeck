import { sql } from 'drizzle-orm';
import { apiCall, session, subAgent } from '../db/schema.ts';
import { type Transaction, insertChunks } from '../db/transaction.ts';
import { parseRemote } from '../team/remote.ts';
import type { BatchApiCall, BatchThread } from './batch.ts';
import { type StoredKey, keptCalls } from './codex-keys.ts';
import { storeFrictions } from './store-frictions.ts';
import { storeRecords } from './store-records.ts';

export interface Sender {
  accountId: number;
  machine: string;
}

function normalRemote(remote: string | null): string | null {
  return remote === null ? null : (parseRemote(remote)?.remote ?? null);
}

function dateOf(value: string | null): Date | null {
  return value === null ? null : new Date(value);
}

function firstBySession<T>(
  threads: readonly BatchThread[],
  valueOf: (thread: BatchThread) => T | undefined,
): T[] {
  const found = new Map<string, T>();
  for (const thread of threads) {
    if (found.has(thread.sessionId)) continue;
    const value = valueOf(thread);
    if (value !== undefined) found.set(thread.sessionId, value);
  }
  return [...found.values()];
}

async function insertSessions(
  tx: Transaction,
  threads: readonly BatchThread[],
  sender: Sender,
): Promise<void> {
  const rows = firstBySession(threads, (thread) => ({
    id: thread.sessionId,
    agent: thread.agent,
    sentByAccountId: sender.accountId,
    sentByMachine: sender.machine,
  }));
  await insertChunks(rows, (chunk) =>
    tx
      .insert(session)
      .values(chunk)
      .onConflictDoUpdate({
        target: session.id,
        set: {
          sentByAccountId: sql`case when ${session.sentByMachine} is null then excluded.sent_by_account_id else ${session.sentByAccountId} end`,
          sentByMachine: sql`coalesce(${session.sentByMachine}, excluded.sent_by_machine)`,
        },
      })
      .returning({ id: session.id }),
  );
}

function isMain(thread: BatchThread): boolean {
  return thread.subAgentId === null && thread.session !== undefined;
}

/** Sets the remote of sessions that have none from threads without session fields; a main thread's own remote, set after, wins. */
async function fillRemotes(
  tx: Transaction,
  threads: readonly BatchThread[],
): Promise<void> {
  const rows = firstBySession(
    threads.filter((thread) => !isMain(thread)),
    (thread) => {
      const remote = normalRemote(thread.remote);
      return remote === null ? undefined : { id: thread.sessionId, remote };
    },
  );
  if (rows.length === 0) return;
  await tx.execute(sql`
    update session s set remote = v.remote
    from jsonb_to_recordset(${JSON.stringify(rows)}::jsonb) as v(id text, remote text)
    where s.id = v.id and s.remote is null`);
}

async function updateMainSessions(
  tx: Transaction,
  threads: readonly BatchThread[],
): Promise<void> {
  const rows = threads.flatMap((thread) => {
    const fields = thread.session;
    if (!isMain(thread) || fields === undefined) return [];
    return [
      {
        id: thread.sessionId,
        cwd: fields.cwd,
        git_branch: fields.gitBranch,
        git_branches: fields.gitBranches,
        title: fields.title,
        first_at: dateOf(fields.firstAt)?.toISOString() ?? null,
        last_at: dateOf(fields.lastAt)?.toISOString() ?? null,
        turn_ended: fields.turnEnded,
        remote: normalRemote(thread.remote),
      },
    ];
  });
  if (rows.length === 0) return;
  await tx.execute(sql`
    update session s set
      cwd = v.cwd,
      cwd_from_main = v.cwd is not null,
      git_branch = v.git_branch,
      git_branches = v.git_branches,
      title = v.title,
      first_at = least(s.first_at, v.first_at),
      last_at = v.last_at,
      turn_ended = v.turn_ended,
      remote = coalesce(v.remote, s.remote)
    from jsonb_to_recordset(${JSON.stringify(rows)}::jsonb) as v(
      id text, cwd text, git_branch text, git_branches text[], title text,
      first_at timestamptz, last_at timestamptz, turn_ended boolean, remote text
    )
    where s.id = v.id`);
}

async function storeSubAgents(
  tx: Transaction,
  threads: readonly BatchThread[],
): Promise<void> {
  const rows = threads.flatMap((thread) => {
    const fields = thread.subAgent;
    if (thread.subAgentId === null || fields === undefined) return [];
    return [
      {
        sessionId: thread.sessionId,
        id: thread.subAgentId,
        toolUseId: fields.toolUseId,
        agentType: fields.agentType,
        description: fields.description,
        model: fields.model,
        cwd: fields.cwd,
        gitBranch: fields.gitBranch,
        firstAt: dateOf(fields.firstAt),
        lastAt: dateOf(fields.lastAt),
      },
    ];
  });
  await insertChunks(rows, (chunk) =>
    tx
      .insert(subAgent)
      .values(chunk)
      .onConflictDoUpdate({
        target: [subAgent.sessionId, subAgent.id],
        set: {
          toolUseId: sql`excluded.tool_use_id`,
          agentType: sql`excluded.agent_type`,
          description: sql`excluded.description`,
          model: sql`excluded.model`,
          cwd: sql`excluded.cwd`,
          gitBranch: sql`excluded.git_branch`,
          lastAt: sql`excluded.last_at`,
          firstAt: sql`least(${subAgent.firstAt}, excluded.first_at)`,
        },
      })
      .returning({ id: subAgent.id }),
  );
}

function callRow(thread: BatchThread, call: BatchApiCall) {
  return {
    sourcePath: thread.fileKey,
    requestKey: call.requestKey,
    sessionId: thread.sessionId,
    subAgentId: thread.subAgentId,
    at: new Date(call.at),
    model: call.model,
    inputTokens: call.inputTokens,
    cacheWriteTokens: call.cacheWriteTokens,
    cacheReadTokens: call.cacheReadTokens,
    outputTokens: call.outputTokens,
  };
}

async function storeCalls(
  tx: Transaction,
  threads: readonly BatchThread[],
  stored: readonly StoredKey[],
): Promise<number> {
  const kept = keptCalls(threads, stored);
  const rows = threads.flatMap((thread, index) =>
    (kept[index] ?? []).map((call) => callRow(thread, call)),
  );
  return insertChunks(rows, (chunk) =>
    tx
      .insert(apiCall)
      .values(chunk)
      .onConflictDoNothing()
      .returning({ id: apiCall.id }),
  );
}

/**
 * Stores threads that each name a different (session, sub-agent) pair, after their
 * forgotten records were removed. `stored` comes from `storedCodexKeys`, read before that.
 * Gives the number of api calls stored.
 */
export async function storeThreads(
  tx: Transaction,
  threads: readonly BatchThread[],
  sender: Sender,
  stored: readonly StoredKey[],
): Promise<number> {
  await insertSessions(tx, threads, sender);
  await fillRemotes(tx, threads);
  await updateMainSessions(tx, threads);
  await storeSubAgents(tx, threads);
  const apiCalls = await storeCalls(tx, threads, stored);
  await storeRecords(tx, threads);
  await storeFrictions(tx, threads);
  return apiCalls;
}

export async function useSubAgentCwds(
  tx: Transaction,
  sessionIds: readonly string[],
): Promise<void> {
  if (sessionIds.length === 0) return;
  const ids = sql.join(
    sessionIds.map((id) => sql`${id}`),
    sql`, `,
  );
  await tx.execute(sql`
    update session s set cwd = f.cwd, git_branch = f.git_branch,
      git_branches = case when f.git_branch = '' then '{}'::text[] else array[f.git_branch] end
    from (
      select s2.id, a.cwd, coalesce(a.git_branch, '') as git_branch
      from session s2
      left join lateral (
        select cwd, git_branch from sub_agent
        where session_id = s2.id and cwd is not null
        order by first_at asc nulls last, id limit 1
      ) a on true
      where s2.id in (${ids}) and not s2.cwd_from_main
    ) f
    where s.id = f.id`);
}
