import { displayReference } from '../issues/reference.ts';

const TASK_ROLES: ReadonlyMap<string, string> = new Map([
  ['worker_for', 'Worker for'],
  ['review', 'Review'],
  ['ship', 'Ship'],
  ['debug', 'Debug'],
  ['check_spec', 'check-spec'],
  ['check_bug', 'check-bug'],
]);

const ROLE_ONLY_NAMES: ReadonlyMap<string, string> = new Map([
  ...TASK_ROLES,
  ['worker', 'Worker for'],
]);

const TASK_NAME =
  /^(worker_for|review|ship|debug|check_spec|check_bug)_(?:([1-9][0-9]{0,9})|([a-z][a-z0-9]{0,9})_([1-9][0-9]{0,8}))(?:_[1-9][0-9]{0,2})?$/;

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

export function codexTaskDescription(name: string, jobIssue: string): string {
  const role = ROLE_ONLY_NAMES.get(name);
  if (role === undefined) return codexSubAgentDescription(name);
  return `${role} ${displayReference(jobIssue)}`;
}
