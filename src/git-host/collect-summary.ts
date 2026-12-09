import type { CollectResult } from './collect.ts';
import { failureMessage, missingTokenMessage } from './types.ts';

export interface SkippedTickets {
  project: string;
  name: string;
  keys: string[];
}

const LISTED_KEYS = 10;

export function skippedMessage({ name, keys }: SkippedTickets): string {
  const listed = keys.slice(0, LISTED_KEYS).join(', ');
  const more = keys.length - LISTED_KEYS;
  const tickets =
    keys.length === 1 ? '1 Jira ticket' : `${String(keys.length)} Jira tickets`;
  return `Skipped ${tickets} of ${name} whose keys FactoryDeck cannot read: ${listed}${more > 0 ? ` and ${String(more)} more` : ''}.`;
}

export function collectSummary(result: CollectResult): string[] {
  return [
    `Collected ${String(result.projects)} projects: ${String(result.issues)} issues and ${String(result.requests)} pull or merge requests updated.`,
    ...result.failures.map(failureMessage),
    ...result.skipped.map(skippedMessage),
  ];
}

export function missingTokenLines(result: CollectResult): string[] {
  return result.missingTokens.map(missingTokenMessage);
}
