import { DEFAULT_ROLE_RULES } from '../roles/default-roles.ts';
import type { RulesKind } from './rules-form.ts';
import type {
  RoleRuleField,
  SaveRoleRulesOutcome,
  StoredRoleRule,
} from './role-rules-api.ts';
import {
  type RuleErrors,
  type RuleFocus,
  type RuleRow,
  errorsOfOutcome,
  rowsOfRules,
  rulesOfRowsOf,
  sameRulesOf,
} from './rules-rows.ts';

export {
  LEAVE_QUESTION,
  SAVE_RULES,
  deletedFocus,
  movedFocus,
  movedRows,
} from './rules-rows.ts';

export const NO_RULE = 'No role rule: sub-agents take their type as role.';

export type RoleRuleRow = RuleRow<RoleRuleField>;

function patternOf(value: string): string | null {
  return value === '' ? null : value;
}

export const ROLE_RULES_KIND: RulesKind<StoredRoleRule, RoleRuleField> = {
  scope: 'role-rules',
  defaults: DEFAULT_ROLE_RULES,
  blank: { name: '', description: '', agentType: '' },
  firstField: 'name',
  fields: ['name', 'description', 'agentType'],
  cellsOf: (rule) => ({
    name: rule.name,
    description: rule.description ?? '',
    agentType: rule.agentType ?? '',
  }),
  ruleOf: (cells) => ({
    name: cells.name,
    description: patternOf(cells.description),
    agentType: patternOf(cells.agentType),
  }),
};

export function rowsOf(
  rules: readonly StoredRoleRule[],
  keyOf: (index: number) => string,
): RoleRuleRow[] {
  return rowsOfRules(ROLE_RULES_KIND, rules, keyOf);
}

export function rulesOfRows(rows: readonly RoleRuleRow[]): StoredRoleRule[] {
  return rulesOfRowsOf(ROLE_RULES_KIND, rows);
}

export function sameRules(
  rows: readonly RoleRuleRow[],
  rules: readonly StoredRoleRule[],
): boolean {
  return sameRulesOf(ROLE_RULES_KIND, rows, rules);
}

export function errorsOf(
  outcome: Exclude<SaveRoleRulesOutcome, { status: 'saved' }>,
  sent: readonly RoleRuleRow[],
  projectName: string,
): RuleErrors<RoleRuleField> {
  return errorsOfOutcome(outcome, sent, projectName);
}

export type RoleRuleFocus = RuleFocus<RoleRuleField>;
