import { inArray, sql } from 'drizzle-orm';
import { apiCall, session } from '../db/schema.ts';
import type { Reader } from '../runners/job-read.ts';

export const SESSION_CHUNK = 5000;

export async function sessionTokens(
  db: Reader,
  ids: readonly string[],
  chunkSize = SESSION_CHUNK,
): Promise<Map<string, number>> {
  const wanted = [...new Set(ids)];
  const result = new Map<string, number>();
  for (let start = 0; start < wanted.length; start += chunkSize) {
    const chunk = wanted.slice(start, start + chunkSize);
    const [stored, sums] = await Promise.all([
      db
        .select({ id: session.id })
        .from(session)
        .where(inArray(session.id, chunk)),
      db
        .select({
          id: apiCall.sessionId,
          tokens: sql<string>`sum(${apiCall.inputTokens} + ${apiCall.cacheWriteTokens} + ${apiCall.cacheReadTokens} + ${apiCall.outputTokens})`,
        })
        .from(apiCall)
        .where(inArray(apiCall.sessionId, chunk))
        .groupBy(apiCall.sessionId),
    ]);
    const totals = new Map(sums.map((row) => [row.id, Number(row.tokens)]));
    for (const { id } of stored) result.set(id, totals.get(id) ?? 0);
  }
  return result;
}
