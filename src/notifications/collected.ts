import type { Transaction } from '../db/transaction.ts';
import { type CollectedSave, queueFoundFacts } from './found.ts';
import { mergeRefusedNotifications } from './merge-refused.ts';
import { mergedNotifications } from './merged.ts';
import { waitingNotifications } from './waiting.ts';

export function queueCollectedFacts(
  tx: Transaction,
  save: CollectedSave,
): Promise<void> {
  return queueFoundFacts(
    tx,
    save,
    [mergedNotifications, mergeRefusedNotifications, waitingNotifications],
    ['merged', 'merge-refused', 'waiting'],
  );
}
