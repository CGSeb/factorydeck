import { closingLine, skillLaunch, userPrompt } from '../db/schema.ts';
import { type Transaction, insertChunks } from '../db/transaction.ts';
import type { BatchThread } from './batch.ts';

function baseOf(thread: BatchThread) {
  return { sourcePath: thread.fileKey, sessionId: thread.sessionId };
}

export async function storeRecords(
  tx: Transaction,
  threads: readonly BatchThread[],
): Promise<void> {
  await insertChunks(
    threads.flatMap((thread) =>
      thread.skillLaunches.map((launch) => ({
        ...baseOf(thread),
        subAgentId: thread.subAgentId,
        recordUuid: launch.recordId,
        at: new Date(launch.at),
        skill: launch.skill,
      })),
    ),
    (chunk) =>
      tx
        .insert(skillLaunch)
        .values(chunk)
        .onConflictDoNothing()
        .returning({ id: skillLaunch.id }),
  );
  await insertChunks(
    threads.flatMap((thread) =>
      thread.prompts.map((prompt) => ({
        ...baseOf(thread),
        recordUuid: prompt.recordId,
        at: new Date(prompt.at),
        promptId: prompt.promptId,
        command: prompt.command,
      })),
    ),
    (chunk) =>
      tx
        .insert(userPrompt)
        .values(chunk)
        .onConflictDoNothing()
        .returning({ id: userPrompt.id }),
  );
  await insertChunks(
    threads.flatMap((thread) =>
      thread.closingLines.map((closing) => ({
        ...baseOf(thread),
        recordUuid: closing.recordId,
        at: new Date(closing.at),
        position: closing.position,
        line: closing.line,
      })),
    ),
    (chunk) =>
      tx
        .insert(closingLine)
        .values(chunk)
        .onConflictDoNothing()
        .returning({ id: closingLine.id }),
  );
}
