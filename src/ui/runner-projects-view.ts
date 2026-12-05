import type { ProjectList } from '../runners/projects.ts';
import type { ProjectsMode } from './projects-choice-state.ts';

export const ALL_PROJECTS = 'All projects';
export const SELECTED_PROJECTS = 'Selected projects';
export const SAME_AS_TOKEN = 'Same as its token';
export const NO_PROJECTS = 'None';
export const OWN_CHOICE = 'Own choice';
export const EDIT_PROJECTS = 'Edit projects';
export const PROJECTS_LABEL = 'Projects';
export const SAVE = 'Save';
export const SAVING = 'Saving…';
export const LOADING_PROJECTS = 'Loading…';
export const PROJECTS_NOT_LOADED = 'Could not load the projects.';
export const NO_TEAM_PROJECT = 'No project in the team yet.';

export const MODE_LABELS: Readonly<Record<ProjectsMode, string>> = {
  same: SAME_AS_TOKEN,
  all: ALL_PROJECTS,
  selected: SELECTED_PROJECTS,
};

export function projectsText(projects: ProjectList): string {
  if (projects === 'all') return ALL_PROJECTS;
  if (projects.length === 0) return NO_PROJECTS;
  return projects.map(({ name }) => name).join(', ');
}

export function editProjectsLabel(name: string): string {
  return `${EDIT_PROJECTS} of ${name}`;
}

export function projectsTitle(name: string): string {
  return `Projects of ${name}`;
}
