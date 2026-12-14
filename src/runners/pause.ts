import { eq } from 'drizzle-orm';
import { z } from 'zod';
import { jobRun } from '../db/schema.ts';
import type { Transaction } from '../db/transaction.ts';
import { lockOwnedRun } from './events.ts';
import type { RunnerOwner } from './runner-owner.ts';

export const UNTIL_ERROR = 'Until must be a time or null';

const untilSchema = z.iso.datetime({ offset: true }).nullable();

export type CheckedPause = { ok: true; until: Date | null } | { ok: false };

export function checkPause(body: Record<string, unknown>): CheckedPause {
  const parsed = untilSchema.safeParse(body['until']);
  if (!parsed.success) return { ok: false };
  return {
    ok: true,
    until: parsed.data === null ? null : new Date(parsed.data),
  };
}

export type PauseResult =
  | { status: 'paused' }
  | { status: 'not-found' }
  | { status: 'ended' }
  | { status: 'invalid' };

export async function pauseRun(
  tx: Transaction,
  owner: RunnerOwner,
  runId: number | undefined,
  checked: CheckedPause,
): Promise<PauseResult> {
  const owned = await lockOwnedRun(tx, owner, runId);
  if (owned.status === 'not-found') return owned;
  if (owned.status === 'ended') return { status: 'ended' };
  if (!checked.ok) return { status: 'invalid' };
  await tx
    .update(jobRun)
    .set({ pausedUntil: checked.until })
    .where(eq(jobRun.id, owned.id));
  return { status: 'paused' };
}
