import { and, eq } from 'drizzle-orm';
import {
  apiCall,
  closingLine,
  friction,
  session,
  skillLaunch,
  subAgent,
  userPrompt,
} from '../db/schema.ts';
import type { Transaction } from '../db/transaction.ts';
import type { BatchThread } from './batch.ts';

export async function forgetThread(
  tx: Transaction,
  thread: BatchThread,
): Promise<void> {
  const { fileKey, sessionId, subAgentId } = thread;
  await tx.delete(apiCall).where(eq(apiCall.sourcePath, fileKey));
  await tx.delete(skillLaunch).where(eq(skillLaunch.sourcePath, fileKey));
  await tx.delete(userPrompt).where(eq(userPrompt.sourcePath, fileKey));
  await tx.delete(closingLine).where(eq(closingLine.sourcePath, fileKey));
  await tx.delete(friction).where(eq(friction.sourcePath, fileKey));
  if (subAgentId === null) {
    await tx
      .update(session)
      .set({ firstAt: null })
      .where(eq(session.id, sessionId));
    return;
  }
  await tx
    .update(subAgent)
    .set({ firstAt: null })
    .where(and(eq(subAgent.sessionId, sessionId), eq(subAgent.id, subAgentId)));
}
