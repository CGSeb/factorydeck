import { field } from './parse.ts';
import type { IssueAssignee } from './types.ts';

export const MAX_ASSIGNEES = 20;

function byCodeUnit(left: string, right: string): number {
  return left < right ? -1 : left > right ? 1 : 0;
}

export function compareAssignees(
  left: IssueAssignee,
  right: IssueAssignee,
): number {
  return (
    byCodeUnit(left.login.toLowerCase(), right.login.toLowerCase()) ||
    byCodeUnit(left.login, right.login)
  );
}

function assignee(entry: unknown, loginKey: string): IssueAssignee[] {
  const login = field(entry, loginKey);
  if (typeof login !== 'string' || login === '') return [];
  const name = field(entry, 'name');
  return [{ login, name: typeof name === 'string' ? name.trim() : '' }];
}

export function assigneesOf(value: unknown, loginKey: string): IssueAssignee[] {
  if (!Array.isArray(value)) return [];
  const unique = new Map<string, IssueAssignee>();
  for (const found of value.flatMap((entry) => assignee(entry, loginKey))) {
    if (!unique.has(found.login)) unique.set(found.login, found);
  }
  return [...unique.values()].sort(compareAssignees).slice(0, MAX_ASSIGNEES);
}
