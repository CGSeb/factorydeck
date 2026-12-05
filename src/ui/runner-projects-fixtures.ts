import type {
  ChosenProjects,
  LoadTeamProjects,
  ProjectOption,
  ProjectsLoad,
  SaveProjects,
  SaveProjectsOutcome,
} from './runner-projects-api.ts';

export const teamProjects: ProjectOption[] = [
  { id: 1, name: 'alpha', remote: 'git.example.test/team/alpha' },
  { id: 2, name: 'Beta', remote: 'git.example.test/team/beta' },
  { id: 3, name: 'gamma', remote: 'git.example.test/team/gamma' },
];

export function projectsLoaderOf(
  load: ProjectsLoad = { status: 'ok', projects: teamProjects },
): LoadTeamProjects {
  return () => Promise.resolve(load);
}

export function pendingProjects(): LoadTeamProjects {
  return () => new Promise<ProjectsLoad>(() => undefined);
}

export function saveAnswer(
  outcome: SaveProjectsOutcome = { status: 'saved' },
): SaveProjects {
  return () => Promise.resolve(outcome);
}

export function pendingSave(): SaveProjects {
  return () => new Promise<SaveProjectsOutcome>(() => undefined);
}

export function chosenAnswer(
  outcome: SaveProjectsOutcome = { status: 'saved' },
): (projects: ChosenProjects) => Promise<SaveProjectsOutcome> {
  return () => Promise.resolve(outcome);
}

export function pendingChosen(): (
  projects: ChosenProjects,
) => Promise<SaveProjectsOutcome> {
  return () => new Promise<SaveProjectsOutcome>(() => undefined);
}
