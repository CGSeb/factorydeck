import type { TrackerRefusal } from './connection-types.ts';
import type { JiraTarget } from './jira.ts';
import { readJiraStatuses } from './jira-project.ts';
import { type ProjectCheck, wantedStates } from './project-check.ts';
import {
  FACTORY_NOT_JIRA,
  JIRA_PROJECT_MISMATCH,
  type ProjectTrackerFactory,
  labelMismatch,
  missingStates,
  teamMismatch,
} from './project-tracker-types.ts';

export interface JiraChoice {
  team: string;
  label: string | null;
}

function factoryRefusal(
  factory: ProjectTrackerFactory,
  { team, label }: JiraChoice,
): TrackerRefusal | undefined {
  if (factory.kind !== 'jira') return FACTORY_NOT_JIRA;
  if (
    factory.team !== null &&
    factory.team.toUpperCase() !== team.toUpperCase()
  ) {
    return teamMismatch(factory.team, team);
  }
  if (factory.label !== null && factory.label !== label) {
    return labelMismatch(factory.label, label);
  }
  if (factory.project !== null) return JIRA_PROJECT_MISMATCH;
  return undefined;
}

export async function checkJiraProjectTracker(
  reader: JiraTarget,
  factory: ProjectTrackerFactory,
  choice: JiraChoice,
): Promise<ProjectCheck> {
  const before = factoryRefusal(factory, choice);
  if (before !== undefined) return { status: 'refused', refusal: before };
  const read = await readJiraStatuses(reader, choice.team);
  if (read.status !== 'ok') {
    const refusal = { error: read.error, message: read.message };
    return { status: read.status, refusal };
  }
  const names = new Set(read.value.map(({ name }) => name));
  const missing = wantedStates(factory).filter(({ name }) => !names.has(name));
  if (missing.length === 0) return { status: 'ok', project: null };
  return {
    status: 'refused',
    refusal: missingStates(choice.team.toUpperCase(), missing, 'Jira project'),
  };
}
