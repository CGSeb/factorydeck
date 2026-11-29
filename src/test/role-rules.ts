import {
  DEFAULT_CONFIG,
  type RoleRule,
  type WorkItemRule,
  type WorkflowConfig,
} from '../roles/config.ts';
import { compiledRoleRule } from '../roles/default-roles.ts';
import {
  type StoredWorkItemRule,
  compiledWorkItemRule,
} from '../roles/default-work-items.ts';

export function roleRule(
  name: string,
  description: string | null,
  agentType: string | null = null,
): RoleRule {
  return compiledRoleRule({ name, description, agentType });
}

export function withRoles(
  roles: RoleRule[],
  projects: Record<string, RoleRule[]> = {},
  config: WorkflowConfig = DEFAULT_CONFIG,
): WorkflowConfig {
  const byRoot = new Map(config.projects);
  for (const [root, list] of Object.entries(projects)) {
    byRoot.set(root, { ...byRoot.get(root), roles: list });
  }
  return { ...config, rules: { ...config.rules, roles }, projects: byRoot };
}

export function workItemRules(...rules: StoredWorkItemRule[]): WorkItemRule[] {
  return rules.map(compiledWorkItemRule);
}

export function withWorkItems(
  workItems: StoredWorkItemRule[],
  projects: Record<string, StoredWorkItemRule[]> = {},
  config: WorkflowConfig = DEFAULT_CONFIG,
): WorkflowConfig {
  return {
    ...config,
    rules: { ...config.rules, workItems: workItemRules(...workItems) },
    projectWorkItems: new Map(
      Object.entries(projects).map(([slug, list]) => [
        slug,
        workItemRules(...list),
      ]),
    ),
  };
}
