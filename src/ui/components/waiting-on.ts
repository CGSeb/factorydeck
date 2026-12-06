import { waitingNumbers } from '../../git-host/waiting.ts';
import type { IssueBlocker, IssueStage } from '../../git-host/types.ts';

export interface WaitingOn {
  number: number;
  more: number;
}

export function waitingOfNumbers(numbers: readonly number[]): WaitingOn | null {
  if (numbers.length === 0) return null;
  return { number: Math.min(...numbers), more: numbers.length - 1 };
}

export function waitingOn(
  stage: IssueStage | null | undefined,
  blockedBy: readonly IssueBlocker[],
): WaitingOn | null {
  return waitingOfNumbers(waitingNumbers(stage, blockedBy));
}

function waitingRef({ number, more }: WaitingOn): string {
  const text = `#${String(number)}`;
  return more > 0 ? `${text} +${String(more)}` : text;
}

export function waitingShortText(waiting: WaitingOn): string {
  return `Waiting on ${waitingRef(waiting)}`;
}

export function waitingSpokenText({ number, more }: WaitingOn): string {
  const text = `Waiting on issue ${String(number)}`;
  return more > 0 ? `${text} and ${String(more)} more` : text;
}

export function startsOnceText(waiting: WaitingOn): string {
  return `Starts once ${waitingRef(waiting)} is merged or closed`;
}
