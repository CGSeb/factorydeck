import { displayReference } from '../issues/reference.ts';
import type { WaitReason } from '../stats/types.ts';
import { cutTo, MAX_TITLE } from './message.ts';
import { type ClosedIssue, issuePath } from './request-message.ts';
import type { Message, MessageLink } from './types.ts';

export const WAIT_REASONS: readonly WaitReason[] = [
  'blocked',
  'spec-question',
  'below-threshold',
  'gates-failed',
];

export interface WaitingFact {
  slug: string;
  issue: ClosedIssue;
  reason: WaitReason;
  since: Date;
  score: number | null;
}

function reasonLine(fact: WaitingFact): string {
  switch (fact.reason) {
    case 'blocked':
      return 'Blocked: remove the label to resume';
    case 'spec-question':
      return 'Spec question';
    case 'below-threshold':
      return `Below threshold (${String(fact.score)})`;
    case 'gates-failed':
      return 'Gates failed';
  }
}

function linkOf(fact: WaitingFact): MessageLink {
  const path = issuePath(fact.slug, fact.issue);
  switch (fact.reason) {
    case 'blocked':
      return {
        label: `Open ${displayReference(fact.issue.reference)}`,
        path,
      };
    case 'spec-question':
      return { label: 'Answer', path: `${path}#questions` };
    case 'below-threshold':
    case 'gates-failed':
      return { label: 'Review', path: `${path}#pull-request` };
  }
}

export function waitingMessage(fact: WaitingFact): Message {
  return {
    title: cutTo(
      `Waiting for a person · ${displayReference(fact.issue.reference)} ${fact.issue.title}`,
      MAX_TITLE,
    ),
    lines: [reasonLine(fact)],
    links: [linkOf(fact)],
    data: {
      issue: {
        reference: fact.issue.reference,
        title: cutTo(fact.issue.title, MAX_TITLE),
      },
      reason: fact.reason,
      since: fact.since.toISOString(),
      score: fact.reason === 'below-threshold' ? fact.score : null,
    },
  };
}

export function waitingKey(
  reference: string,
  reason: WaitReason,
  since: Date,
): string {
  return `waiting:${reference}:${reason}:${since.toISOString()}`;
}
