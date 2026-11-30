import {
  DEFAULT_WORK_ITEM_RULES,
  WORK_ITEM_SOURCES,
} from '../roles/default-work-items.ts';
import type { RulesKind } from './rules-form.ts';
import type {
  StoredWorkItemRule,
  WorkItemRuleField,
} from './work-item-rules-api.ts';

export const NO_WORK_ITEM_RULE =
  'No work item rule: threads have no work item.';

export const WORK_ITEM_RULES_KIND: RulesKind<
  StoredWorkItemRule,
  WorkItemRuleField
> = {
  scope: 'work-item-rules',
  defaults: DEFAULT_WORK_ITEM_RULES,
  blank: { from: 'description', pattern: '' },
  firstField: 'from',
  fields: ['from', 'pattern'],
  cellsOf: (rule) => ({ from: rule.from, pattern: rule.pattern }),
  ruleOf: (cells) => ({
    from:
      WORK_ITEM_SOURCES.find((source) => source === cells.from) ??
      'description',
    pattern: cells.pattern,
  }),
};
