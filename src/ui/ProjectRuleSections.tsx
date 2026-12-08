import type { ReactElement } from 'react';
import type { ListedProject } from './projects-api.ts';
import type { LoadRoleRules, SaveRoleRules } from './role-rules-api.ts';
import { RoleRulesSection } from './RoleRulesSection.tsx';
import type {
  LoadWorkItemRules,
  SaveWorkItemRules,
} from './work-item-rules-api.ts';
import { WorkItemRulesSection } from './WorkItemRulesSection.tsx';

export interface ProjectRuleSectionsProps {
  project: ListedProject;
  sources: {
    loadRoleRules?: LoadRoleRules | undefined;
    saveRoleRules?: SaveRoleRules | undefined;
    loadWorkItemRules?: LoadWorkItemRules | undefined;
    saveWorkItemRules?: SaveWorkItemRules | undefined;
  };
  reload: number;
  onRulesChanged: (changed: boolean) => void;
  onWorkItemRulesChanged: (changed: boolean) => void;
}

export function ProjectRuleSections({
  project,
  sources,
  reload,
  onRulesChanged,
  onWorkItemRulesChanged,
}: ProjectRuleSectionsProps): ReactElement {
  const { loadRoleRules, saveRoleRules, loadWorkItemRules, saveWorkItemRules } =
    sources;
  return (
    <>
      {loadRoleRules !== undefined && saveRoleRules !== undefined && (
        <RoleRulesSection
          key={`rules-${String(project.id)}`}
          project={project}
          loadRoleRules={loadRoleRules}
          saveRoleRules={saveRoleRules}
          onChanged={onRulesChanged}
        />
      )}
      {loadWorkItemRules !== undefined && saveWorkItemRules !== undefined && (
        <WorkItemRulesSection
          key={`work-item-rules-${String(project.id)}`}
          project={project}
          loadWorkItemRules={loadWorkItemRules}
          saveWorkItemRules={saveWorkItemRules}
          onChanged={onWorkItemRulesChanged}
          reload={reload}
        />
      )}
    </>
  );
}
