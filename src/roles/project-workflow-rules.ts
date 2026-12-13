import type { Database } from '../db/client.ts';
import type { WorkflowRules } from './config.ts';
import { compiledRoleRule } from './default-roles.ts';
import { compiledWorkItemRule } from './default-work-items.ts';
import {
  roleRuleStore,
  rulesWithBuiltIn,
  workItemRuleStore,
} from './project-rules.ts';

export async function projectWorkflowRules(
  db: Database,
  projectId: number,
): Promise<WorkflowRules> {
  const roles = await rulesWithBuiltIn(roleRuleStore(db), projectId);
  const workItems = await rulesWithBuiltIn(workItemRuleStore(db), projectId);
  return {
    roles: [...(roles?.rules ?? []), ...(roles?.builtIn ?? [])].map(
      compiledRoleRule,
    ),
    workItems: [
      ...(workItems?.rules ?? []).filter(({ from }) => from !== 'marker'),
      ...(workItems?.builtIn ?? []),
    ].map(compiledWorkItemRule),
  };
}
