import { DEFAULT_TOKENS_ID } from './git-host-view.ts';
import { withProject } from './project-param.ts';
import type { DefaultTokensSet, ProjectsView } from './projects-api.ts';

export const PROJECTS_PATH = '/projects';

export interface SettingsContext {
  refreshSeconds: number;
  secretKey: boolean;
  defaultTokens: DefaultTokensSet | undefined;
  defaultTokensHref: string;
}

export function settingsContext(
  view: Extract<ProjectsView, { status: 'ok' }>,
  selected: string | undefined,
): SettingsContext {
  return {
    refreshSeconds: view.refreshSeconds,
    secretKey: view.secretKey === true,
    defaultTokens: view.defaultTokens,
    defaultTokensHref: `${withProject(PROJECTS_PATH, selected)}#${DEFAULT_TOKENS_ID}`,
  };
}
