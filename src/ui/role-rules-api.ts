import type { StoredRoleRule } from '../roles/default-roles.ts';
import { defaultFetch } from './api-client.ts';
import type { RoleRuleField } from '../roles/rule-fields.ts';
import {
  type LoadRules,
  type RulesEndpoint,
  type RulesView,
  type SaveRules,
  type SaveRulesOutcome,
  rulesLoader,
  rulesSaver,
  rulesUrl,
} from './rules-api.ts';

export type { RoleRuleField, StoredRoleRule };

export type RoleRulesView = RulesView<StoredRoleRule>;

export type LoadRoleRules = LoadRules<StoredRoleRule>;

export type SaveRoleRulesOutcome = SaveRulesOutcome<
  StoredRoleRule,
  RoleRuleField
>;

export type SaveRoleRules = SaveRules<StoredRoleRule, RoleRuleField>;

const ROLE_KIND = 'role';

export function roleRulesUrl(projectId: number): string {
  return rulesUrl(ROLE_KIND, projectId);
}

function isPattern(value: unknown): value is string | null {
  return value === null || typeof value === 'string';
}

const ROLE_RULES: RulesEndpoint<StoredRoleRule, RoleRuleField> = {
  kind: ROLE_KIND,
  fields: ['name', 'description', 'agentType'],
  ruleOf: ({ name, description, agentType }) =>
    typeof name === 'string' && isPattern(description) && isPattern(agentType)
      ? { name, description, agentType }
      : undefined,
};

export function roleRulesLoader(
  fetchImpl: typeof fetch = defaultFetch,
): LoadRoleRules {
  return rulesLoader(ROLE_RULES, fetchImpl);
}

export function roleRulesSaver(
  fetchImpl: typeof fetch = defaultFetch,
): SaveRoleRules {
  return rulesSaver(ROLE_RULES, fetchImpl);
}
