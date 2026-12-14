import { eq } from 'drizzle-orm';
import { gitHostMilestone } from '../db/schema.ts';
import type { Transaction } from '../db/transaction.ts';
import type { MilestoneRecord } from './types.ts';

const CHUNK = 500;

export async function replaceMilestones(
  tx: Transaction,
  remote: string,
  milestones: readonly MilestoneRecord[],
): Promise<void> {
  await tx.delete(gitHostMilestone).where(eq(gitHostMilestone.remote, remote));
  for (let index = 0; index < milestones.length; index += CHUNK) {
    await tx
      .insert(gitHostMilestone)
      .values(
        milestones
          .slice(index, index + CHUNK)
          .map((milestone) => ({ ...milestone, remote })),
      );
  }
}
