import type { ReactElement } from 'react';
import { WORK_ITEM_SOURCES } from '../roles/default-work-items.ts';
import type { ListedProject } from './projects-api.ts';
import { type RuleColumn, RulesSection } from './RulesSection.tsx';
import type {
  LoadWorkItemRules,
  SaveWorkItemRules,
  WorkItemRuleField,
} from './work-item-rules-api.ts';
import {
  NO_WORK_ITEM_RULE,
  WORK_ITEM_RULES_KIND,
} from './work-item-rules-rows.ts';

export interface WorkItemRulesSectionProps {
  project: ListedProject;
  loadWorkItemRules: LoadWorkItemRules;
  saveWorkItemRules: SaveWorkItemRules;
  onChanged?: ((changed: boolean) => void) | undefined;
  reload?: number | undefined;
}

const COLUMNS: readonly RuleColumn<WorkItemRuleField>[] = [
  { field: 'from', label: 'From', options: WORK_ITEM_SOURCES },
  { field: 'pattern', label: 'Pattern', pattern: true },
];

export function WorkItemRulesSection({
  project,
  loadWorkItemRules,
  saveWorkItemRules,
  onChanged,
  reload,
}: WorkItemRulesSectionProps): ReactElement {
  return (
    <RulesSection
      heading="Work item rules"
      kind={WORK_ITEM_RULES_KIND}
      columns={COLUMNS}
      noRule={NO_WORK_ITEM_RULE}
      project={project}
      loadRules={loadWorkItemRules}
      saveRules={saveWorkItemRules}
      onChanged={onChanged}
      reload={reload}
    />
  );
}
