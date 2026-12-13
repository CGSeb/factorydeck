import type {
  CollectedIssue,
  LabelEvent,
  RequestRecord,
  SerenityReport,
} from '../git-host/types.ts';
import type { NotificationEvent } from '../notifications/types.ts';
import {
  FIRST_RUN,
  MINUTE,
  type MergedSaves,
  issue,
  merged,
} from './merged-saves.ts';
import { addWebhook, later } from './webhooks.ts';

export const AT = later(MINUTE, FIRST_RUN);
export const NEEDS_SPEC = 'agent:needs-spec';
export const BLOCKED = 'agent:blocked';

export function change(label: string, at: Date, added = true): LabelEvent {
  return { label, added, at: at.toISOString() };
}

export function waiting(
  number: number,
  labels: string[],
  labelEvents: LabelEvent[],
  extra: Partial<Extract<CollectedIssue, { number: number }>> = {},
): CollectedIssue {
  return issue(number, {
    state: 'open',
    labels: ['spec', ...labels].map((name) => ({ name, color: null })),
    labelEvents,
    ...extra,
  });
}

export function report(
  at: Date,
  extra: Partial<SerenityReport> = {},
): SerenityReport {
  return {
    score: 72,
    threshold: 80,
    rounds: 1,
    gatesPassed: true,
    at: at.toISOString(),
    ...extra,
  };
}

export function open(
  number: number,
  closes: string[],
  reports: SerenityReport[],
): RequestRecord {
  return merged(number, null, closes, {
    state: 'open',
    report: reports.at(-1) ?? null,
    reports,
  });
}

export async function subscribed(
  t: MergedSaves,
  events: NotificationEvent[] = ['waiting'],
): Promise<void> {
  await addWebhook(t.db(), t.projectId(), { events });
  await t.firstRead();
}

export const questioned = (at: Date = AT): CollectedIssue =>
  waiting(12, [NEEDS_SPEC], [change(NEEDS_SPEC, at)]);
