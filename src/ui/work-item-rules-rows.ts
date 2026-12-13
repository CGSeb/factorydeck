import {
  WORK_ITEM_SOURCES,
  type WorkItemSource,
} from '../roles/default-work-items.ts';
import type { RulesKind } from './rules-form.ts';
import type {
  StoredWorkItemRule,
  WorkItemRuleField,
} from './work-item-rules-api.ts';

export const NO_WORK_ITEM_RULE = 'No added work item rule.';

export const ADDED_WORK_ITEM_SOURCES: readonly WorkItemSource[] =
  WORK_ITEM_SOURCES.filter((source) => source !== 'marker');

export const WORK_ITEM_RULES_KIND: RulesKind<
  StoredWorkItemRule,
  WorkItemRuleField
> = {
  scope: 'work-item-rules',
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
