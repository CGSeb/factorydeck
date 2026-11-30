import type { ReactElement } from 'react';
import type { ListedProject } from './projects-api.ts';
import type {
  LoadRoleRules,
  RoleRuleField,
  SaveRoleRules,
} from './role-rules-api.ts';
import { NO_RULE, ROLE_RULES_KIND } from './role-rules-rows.ts';
import { type RuleColumn, RulesSection } from './RulesSection.tsx';

export interface RoleRulesSectionProps {
  project: ListedProject;
  loadRoleRules: LoadRoleRules;
  saveRoleRules: SaveRoleRules;
  onChanged?: ((changed: boolean) => void) | undefined;
}

const COLUMNS: readonly RuleColumn<RoleRuleField>[] = [
  { field: 'name', label: 'Name' },
  { field: 'description', label: 'Description pattern', pattern: true },
  { field: 'agentType', label: 'Agent type pattern', pattern: true },
];

export function RoleRulesSection({
  project,
  loadRoleRules,
  saveRoleRules,
  onChanged,
}: RoleRulesSectionProps): ReactElement {
  return (
    <RulesSection
      heading="Role rules"
      kind={ROLE_RULES_KIND}
      columns={COLUMNS}
      noRule={NO_RULE}
      project={project}
      loadRules={loadRoleRules}
      saveRules={saveRoleRules}
      onChanged={onChanged}
    />
  );
}
