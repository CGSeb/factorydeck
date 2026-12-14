import { Param, inArray, sql } from 'drizzle-orm';
import {
  apiCall,
  closingLine,
  friction,
  session,
  skillLaunch,
  userPrompt,
} from '../db/schema.ts';
import type { Transaction } from '../db/transaction.ts';
import type { BatchThread } from './batch.ts';

/** Removes what earlier sends stored for these threads, which are read again from the start. */
export async function forgetThreads(
  tx: Transaction,
  threads: readonly BatchThread[],
): Promise<void> {
  if (threads.length === 0) return;
  const fileKeys = threads.map((thread) => thread.fileKey);
  await tx.delete(apiCall).where(inArray(apiCall.sourcePath, fileKeys));
  await tx.delete(skillLaunch).where(inArray(skillLaunch.sourcePath, fileKeys));
  await tx.delete(userPrompt).where(inArray(userPrompt.sourcePath, fileKeys));
  await tx.delete(closingLine).where(inArray(closingLine.sourcePath, fileKeys));
  await tx.delete(friction).where(inArray(friction.sourcePath, fileKeys));
  const mains = threads.filter((thread) => thread.subAgentId === null);
  if (mains.length > 0) {
    await tx
      .update(session)
      .set({ firstAt: null })
      .where(
        inArray(
          session.id,
          mains.map((thread) => thread.sessionId),
        ),
      );
  }
  const subAgents = threads.flatMap((thread) =>
    thread.subAgentId === null
      ? []
      : [{ sessionId: thread.sessionId, id: thread.subAgentId }],
  );
  if (subAgents.length === 0) return;
  await tx.execute(sql`
    update sub_agent set first_at = null
    where (session_id, id) in (
      select * from unnest(
        ${new Param(subAgents.map((item) => item.sessionId))}::text[],
        ${new Param(subAgents.map((item) => item.id))}::text[]
      )
    )`);
}
