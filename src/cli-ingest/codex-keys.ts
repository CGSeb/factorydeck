import { and, inArray } from 'drizzle-orm';
import { apiCall } from '../db/schema.ts';
import type { Transaction } from '../db/transaction.ts';
import { TOKEN_COUNT_KEY } from '../ingest/codex-usage.ts';
import type { BatchApiCall, BatchThread } from './batch.ts';

const KEY_CHUNK = 500;

function checkedKeys(thread: BatchThread): string[] {
  if (thread.agent !== 'codex') return [];
  return thread.apiCalls
    .map((call) => call.requestKey)
    .filter((key) => !key.startsWith(TOKEN_COUNT_KEY));
}

export interface StoredKey {
  sessionId: string;
  sourcePath: string;
  requestKey: string;
}

/** The api calls already stored for the codex threads' sessions under the keys they send, read before any of them is forgotten. */
export async function storedCodexKeys(
  tx: Transaction,
  threads: readonly BatchThread[],
): Promise<StoredKey[]> {
  const codex = threads.filter((thread) => thread.agent === 'codex');
  const sessions = [...new Set(codex.map((thread) => thread.sessionId))];
  const keys = [...new Set(codex.flatMap(checkedKeys))];
  const stored: StoredKey[] = [];
  for (let index = 0; index < keys.length; index += KEY_CHUNK) {
    stored.push(
      ...(await tx
        .select({
          sessionId: apiCall.sessionId,
          sourcePath: apiCall.sourcePath,
          requestKey: apiCall.requestKey,
        })
        .from(apiCall)
        .where(
          and(
            inArray(apiCall.sessionId, sessions),
            inArray(apiCall.requestKey, keys.slice(index, index + KEY_CHUNK)),
          ),
        )),
    );
  }
  return stored;
}

/**
 * The calls each thread stores. A codex call another file of the session already holds is
 * left out, as storing the threads one by one in batch order would: the earlier threads'
 * calls count, and so do the stored calls of files not forgotten before the thread.
 */
export function keptCalls(
  threads: readonly BatchThread[],
  stored: readonly StoredKey[],
): BatchApiCall[][] {
  const storedBySession = new Map<string, StoredKey[]>();
  for (const row of stored) {
    const rows = storedBySession.get(row.sessionId);
    if (rows === undefined) storedBySession.set(row.sessionId, [row]);
    else rows.push(row);
  }
  const forgotten = new Set<string>();
  const added = new Map<string, Set<string>>();
  return threads.map((thread) => {
    const checked = new Set(checkedKeys(thread));
    let calls = thread.apiCalls;
    if (checked.size > 0) {
      const elsewhere = new Set(added.get(thread.sessionId));
      for (const row of storedBySession.get(thread.sessionId) ?? []) {
        if (
          row.sourcePath !== thread.fileKey &&
          !forgotten.has(row.sourcePath)
        ) {
          elsewhere.add(row.requestKey);
        }
      }
      calls = calls.filter(
        (call) =>
          !checked.has(call.requestKey) || !elsewhere.has(call.requestKey),
      );
    }
    if (thread.from === 0) forgotten.add(thread.fileKey);
    const keys = added.get(thread.sessionId) ?? new Set<string>();
    for (const call of calls) keys.add(call.requestKey);
    added.set(thread.sessionId, keys);
    return calls;
  });
}
