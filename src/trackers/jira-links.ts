import { field, list, text } from '../git-host/parse.ts';
import { parseReference } from '../issues/reference.ts';

export const JIRA_BLOCKS = 'Blocks';

export function isJiraKey(key: string): boolean {
  const ref = parseReference(key);
  return ref !== null && !/^[0-9]/.test(ref);
}

export function jiraBlockedBy(issuelinks: unknown, key: string): string[] {
  const keys = list(issuelinks)
    .filter((link) => field(link['type'], 'name') === JIRA_BLOCKS)
    .map((link) => text(field(link['inwardIssue'], 'key')))
    .filter((blocker) => blocker !== key && isJiraKey(blocker));
  return [...new Set(keys)];
}
