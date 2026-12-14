import {
  type StoredWorkItemRule,
  WORK_ITEM_SOURCES,
} from '../roles/default-work-items.ts';
import type { WorkItemRuleField } from '../roles/rule-fields.ts';
import { defaultFetch } from './api-client.ts';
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

export type { StoredWorkItemRule, WorkItemRuleField };

export type WorkItemRulesView = RulesView<StoredWorkItemRule>;

export type LoadWorkItemRules = LoadRules<StoredWorkItemRule>;

export type SaveWorkItemRulesOutcome = SaveRulesOutcome<
  StoredWorkItemRule,
  WorkItemRuleField
>;

export type SaveWorkItemRules = SaveRules<
  StoredWorkItemRule,
  WorkItemRuleField
>;

const WORK_ITEM_KIND = 'work_item';

export function workItemRulesUrl(projectId: number): string {
  return rulesUrl(WORK_ITEM_KIND, projectId);
}

const WORK_ITEM_RULES: RulesEndpoint<StoredWorkItemRule, WorkItemRuleField> = {
  kind: WORK_ITEM_KIND,
  fields: ['from', 'pattern'],
  ruleOf: ({ from, pattern }) => {
    const source = WORK_ITEM_SOURCES.find((known) => known === from);
    return source !== undefined && typeof pattern === 'string'
      ? { from: source, pattern }
      : undefined;
  },
};

export function workItemRulesLoader(
  fetchImpl: typeof fetch = defaultFetch,
): LoadWorkItemRules {
  return rulesLoader(WORK_ITEM_RULES, fetchImpl);
}

export function workItemRulesSaver(
  fetchImpl: typeof fetch = defaultFetch,
): SaveWorkItemRules {
  return rulesSaver(WORK_ITEM_RULES, fetchImpl);
}
