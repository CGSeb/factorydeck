import type { IssueAssignee } from '../../git-host/types.ts';

export const SHOWN_ASSIGNEES = 2;

export const NO_ASSIGNEE = 'None';

export function assigneesShortText(
  assignees: readonly IssueAssignee[],
): string {
  const shown = assignees
    .slice(0, SHOWN_ASSIGNEES)
    .map(({ login }) => `@${login}`);
  const more = assignees.length - SHOWN_ASSIGNEES;
  return [...shown, ...(more > 0 ? [`+${String(more)}`] : [])].join(' ');
}

export function assigneesSpokenText(
  assignees: readonly IssueAssignee[],
): string {
  const shown = assignees
    .slice(0, SHOWN_ASSIGNEES)
    .map(({ login }) => login)
    .join(', ');
  const more = assignees.length - SHOWN_ASSIGNEES;
  return more > 0
    ? `Assigned to ${shown} and ${String(more)} more`
    : `Assigned to ${shown}`;
}

export function assigneeFullText({ login, name }: IssueAssignee): string {
  return name === '' || name.toLowerCase() === login.toLowerCase()
    ? `@${login}`
    : `${name} (@${login})`;
}

export function assigneesFullText(assignees: readonly IssueAssignee[]): string {
  return assignees.length === 0
    ? NO_ASSIGNEE
    : assignees.map(assigneeFullText).join(', ');
}
