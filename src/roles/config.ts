import { UNASSIGNED_ROLE } from './types.ts';
import { DEFAULT_ROLES } from './default-roles.ts';
import {
  DEFAULT_WORK_ITEM_RULES,
  WORK_ITEM_SOURCES,
  type WorkItemSource,
  compiledWorkItemRule,
} from './default-work-items.ts';

export const MAIN_ROLE = 'main';
export {
  DEFAULT_ROLES,
  UNASSIGNED_ROLE,
  WORK_ITEM_SOURCES,
  type WorkItemSource,
};

export interface RoleRule {
  name: string;
  description?: RegExp | undefined;
  agentType?: RegExp | undefined;
}

export interface WorkItemRule {
  from: WorkItemSource;
  pattern: RegExp;
  capture?: number | undefined;
}

export interface WorkflowRules {
  roles: RoleRule[];
  workItems: WorkItemRule[];
}

export interface WorkflowConfig {
  rules: WorkflowRules;
  projectRoles?: Map<string, RoleRule[]> | undefined;
  projectWorkItems?: Map<string, WorkItemRule[]> | undefined;
}

export const DEFAULT_RULES: WorkflowRules = {
  roles: [...DEFAULT_ROLES],
  workItems: DEFAULT_WORK_ITEM_RULES.map(compiledWorkItemRule),
};

export const DEFAULT_CONFIG: WorkflowConfig = { rules: DEFAULT_RULES };

export function rulesFor(
  config: WorkflowConfig,
  project?: string,
): WorkflowRules {
  const projectRoles =
    project === undefined ? undefined : config.projectRoles?.get(project);
  const projectWorkItems =
    project === undefined ? undefined : config.projectWorkItems?.get(project);
  return {
    roles: projectRoles ?? config.rules.roles,
    workItems: projectWorkItems ?? config.rules.workItems,
  };
}

export function roleOf(
  rules: WorkflowRules,
  agent: { agentType: string; description: string },
): string {
  const rule = rules.roles.find(
    ({ description, agentType }) =>
      (description === undefined || description.test(agent.description)) &&
      (agentType === undefined || agentType.test(agent.agentType)),
  );
  if (rule !== undefined) return rule.name;
  return agent.agentType === '' ? UNASSIGNED_ROLE : agent.agentType;
}

export interface ThreadTexts {
  description?: string | undefined;
  branch: string;
  title?: string | undefined;
}

export function issueNumber(capture: string | undefined): number | null {
  if (capture === undefined || !/^\d+$/.test(capture)) return null;
  const value = Number(capture);
  return Number.isSafeInteger(value) && value > 0 ? value : null;
}

export function workItemOf(
  rules: WorkflowRules,
  texts: ThreadTexts,
): number | null {
  for (const { from, pattern } of rules.workItems) {
    if (from === 'marker') continue;
    const text = texts[from];
    if (text === undefined) continue;
    const value = issueNumber(pattern.exec(text)?.[1]);
    if (value !== null) return value;
  }
  return null;
}
