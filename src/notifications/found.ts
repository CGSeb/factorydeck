import { eq } from 'drizzle-orm';
import { project } from '../db/schema.ts';
import type { Transaction } from '../db/transaction.ts';
import type { StageLabels } from '../git-host/outcome.ts';
import type { GitHostName } from '../git-host/types.ts';
import { compareReferences } from '../issues/reference.ts';
import { queueNotification } from './queue.ts';
import type { Message, NotificationEvent } from './types.ts';

export const RUN_MARGIN_MS = 10 * 60 * 1000;
export const LOOK_BACK_MS = 7 * 24 * 60 * 60 * 1000;

export interface CollectedSave {
  remote: string;
  gitHost: GitHostName;
  replace: boolean;
  startedAt: Date;
  previousSyncedFrom: Date | null;
  now: Date;
  autoMerge: boolean | null;
  bugLabel: string | null;
  labels: StageLabels;
}

export interface FoundNotification {
  event: NotificationEvent;
  number: number;
  rank?: number;
  reference?: string;
  key: string;
  message: Message;
  at: Date;
  skipSubscribersOf?: readonly NotificationEvent[];
}

export type FactFinder = (
  tx: Transaction,
  save: CollectedSave,
  slug: string,
  from: Date,
) => Promise<FoundNotification[]>;

export function windowStart(
  notifySince: Date,
  previousSyncedFrom: Date | null,
  now: Date,
): Date {
  const bounds = [
    notifySince.getTime(),
    now.getTime() - LOOK_BACK_MS,
    ...(previousSyncedFrom === null
      ? []
      : [previousSyncedFrom.getTime() - RUN_MARGIN_MS]),
  ];
  return new Date(Math.max(...bounds));
}

export function queueOrder(
  events: readonly NotificationEvent[],
): (a: FoundNotification, b: FoundNotification) => number {
  return (a, b) =>
    a.at.getTime() - b.at.getTime() ||
    events.indexOf(a.event) - events.indexOf(b.event) ||
    (a.rank ?? 0) - (b.rank ?? 0) ||
    a.number - b.number ||
    compareReferences(a.reference ?? '', b.reference ?? '');
}

export async function queueFoundFacts(
  tx: Transaction,
  save: CollectedSave,
  finders: readonly FactFinder[],
  events: readonly NotificationEvent[],
): Promise<void> {
  const [found] = await tx
    .select({
      id: project.id,
      slug: project.slug,
      notifySince: project.notifySince,
    })
    .from(project)
    .where(eq(project.remote, save.remote));
  if (found === undefined) return;
  if (save.replace || found.notifySince === null) {
    await tx
      .update(project)
      .set({ notifySince: save.startedAt })
      .where(eq(project.id, found.id));
    return;
  }
  const from = windowStart(
    found.notifySince,
    save.previousSyncedFrom,
    save.now,
  );
  const notifications: FoundNotification[] = [];
  for (const finder of finders) {
    notifications.push(...(await finder(tx, save, found.slug, from)));
  }
  notifications.sort(queueOrder(events));
  for (const { event, key, message, at, skipSubscribersOf } of notifications) {
    await queueNotification(
      tx,
      {
        projectId: found.id,
        event,
        key,
        message,
        at,
        ...(skipSubscribersOf === undefined ? {} : { skipSubscribersOf }),
      },
      save.now,
    );
  }
}
