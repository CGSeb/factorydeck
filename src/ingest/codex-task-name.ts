import { displayReference } from '../issues/reference.ts';

const TASK_ROLES: ReadonlyMap<string, string> = new Map([
  ['worker_for', 'Worker for'],
  ['worker', 'Worker for'],
  ['review', 'Review'],
  ['ship', 'Ship'],
  ['debug', 'Debug'],
  ['check_spec', 'check-spec'],
  ['check_bug', 'check-bug'],
]);

const TASK_NAME =
  /^(worker_for|worker|review|ship|debug|check_spec|check_bug)_(?:([1-9][0-9]{0,9})|([a-z][a-z0-9]{0,9})_([1-9][0-9]{0,8}))(?:_[a-z0-9]{1,20}){0,3}$/;

export function codexSubAgentDescription(agentPath: string): string {
  const name = agentPath.slice(agentPath.lastIndexOf('/') + 1);
  const match = TASK_NAME.exec(name);
  const role = TASK_ROLES.get(match?.[1] ?? '');
  if (match === null || role === undefined) return agentPath;
  const [, , number, team = '', key = ''] = match;
  const reference =
    number === undefined ? `${team.toUpperCase()}-${key}` : `#${number}`;
  return `${role} ${reference}`;
}

export function codexTaskDescription(
  message: string,
  jobIssue: string,
): string {
  // A spawn prompt can include instructions after the task name.
  const name = /^(\S+) [-–—] /u.exec(message)?.[1] ?? message;
  const role = TASK_ROLES.get(name);
  if (role !== undefined) return `${role} ${displayReference(jobIssue)}`;
  const description = codexSubAgentDescription(name);
  return description === name ? message : description;
}
