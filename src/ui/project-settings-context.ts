import { DEFAULT_TOKENS_ID } from './git-host-view.ts';
import { GITHUB_APP_ID } from './github-app-view.ts';
import { withProject } from './project-param.ts';
import type { DefaultTokensSet, ProjectsView } from './projects-api.ts';

export const PROJECTS_PATH = '/projects';

export interface SettingsContext {
  refreshSeconds: number;
  secretKey: boolean;
  defaultTokens: DefaultTokensSet | undefined;
  defaultTokensHref: string;
  githubApp: boolean;
  githubAppHref: string;
}

export function settingsContext(
  view: Extract<ProjectsView, { status: 'ok' }>,
  selected: string | undefined,
): SettingsContext {
  const projects = withProject(PROJECTS_PATH, selected);
  return {
    refreshSeconds: view.refreshSeconds,
    secretKey: view.secretKey === true,
    defaultTokens: view.defaultTokens,
    defaultTokensHref: `${projects}#${DEFAULT_TOKENS_ID}`,
    githubApp: view.githubApp === true,
    githubAppHref: `${projects}#${GITHUB_APP_ID}`,
  };
}
