import type { ReactElement } from 'react';
import type { IssueAssignee } from '../../git-host/types.ts';
import { assigneesShortText, assigneesSpokenText } from './assignees.ts';
import './controls.css';
import './work.css';

export interface AssigneeListProps {
  assignees: readonly IssueAssignee[];
  className?: string;
}

export function AssigneeList({
  assignees,
  className,
}: AssigneeListProps): ReactElement | null {
  if (assignees.length === 0) return null;
  return (
    <span
      className={
        className === undefined ? 'fd-assignees' : `fd-assignees ${className}`
      }
    >
      <span aria-hidden="true">{assigneesShortText(assignees)}</span>
      <span className="fd-visually-hidden">
        {assigneesSpokenText(assignees)}
      </span>
    </span>
  );
}
