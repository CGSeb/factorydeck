import type { SaveAutomation } from './automation-api.ts';
import type { RemoveToken, SaveToken } from './git-host-token-api.ts';
import type { MaybeTrackerSources } from './project-tracker-api.ts';
import type { LoadProjects, SaveProject } from './projects-api.ts';
import type { LoadRoleRules, SaveRoleRules } from './role-rules-api.ts';
import type { MaybeWebhookSources } from './webhooks-api.ts';
import type {
  LoadWorkItemRules,
  SaveWorkItemRules,
} from './work-item-rules-api.ts';

export interface ProjectSettingsPageProps
  extends MaybeTrackerSources, MaybeWebhookSources {
  loadProjects: LoadProjects;
  saveProject: SaveProject;
  loadRoleRules?: LoadRoleRules | undefined;
  saveRoleRules?: SaveRoleRules | undefined;
  loadWorkItemRules?: LoadWorkItemRules | undefined;
  saveWorkItemRules?: SaveWorkItemRules | undefined;
  saveToken?: SaveToken | undefined;
  removeToken?: RemoveToken | undefined;
  saveAutomation?: SaveAutomation | undefined;
}

export type ProjectSettingsSections = Omit<
  ProjectSettingsPageProps,
  'loadProjects' | 'saveProject'
>;
