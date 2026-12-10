import { waitingReferences } from '../../git-host/waiting.ts';
import type { IssueBlocker, IssueStage } from '../../git-host/types.ts';
import { compareReferences, displayReference } from '../../issues/reference.ts';

export interface WaitingOn {
  reference: string;
  more: number;
}

export function waitingOfReferences(
  references: readonly string[],
): WaitingOn | null {
  const [first] = references.toSorted(compareReferences);
  if (first === undefined) return null;
  return { reference: first, more: references.length - 1 };
}

export function waitingOn(
  stage: IssueStage | null | undefined,
  blockedBy: readonly IssueBlocker[],
): WaitingOn | null {
  return waitingOfReferences(waitingReferences(stage, blockedBy));
}

function waitingRef({ reference, more }: WaitingOn): string {
  const text = displayReference(reference);
  return more > 0 ? `${text} +${String(more)}` : text;
}

export function waitingShortText(waiting: WaitingOn): string {
  return `Waiting on ${waitingRef(waiting)}`;
}

export function waitingSpokenText({ reference, more }: WaitingOn): string {
  const text = `Waiting on issue ${reference}`;
  return more > 0 ? `${text} and ${String(more)} more` : text;
}

export function startsOnceText(waiting: WaitingOn): string {
  return `Starts once ${waitingRef(waiting)} is merged or closed`;
}

export const NOT_COLLECTED = 'Not collected';

export function waitingHeading(count: number): string {
  return `Waiting on ${String(count)} ${count === 1 ? 'issue' : 'issues'}`;
}
