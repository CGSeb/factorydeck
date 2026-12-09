import type {
  SaveAutomation,
  SaveAutomationOutcome,
} from './automation-api.ts';
import { priorityLabels } from '../team/priority-labels.ts';
import { storedModel } from '../team/project-model.ts';
import { someMilestones } from './automation-fixtures.ts';
import { githubWithToken } from './git-host-token-fixtures.ts';
import type {
  ListedProject,
  LoadProjects,
  ProjectAutomation,
} from './projects-api.ts';

export const SETTINGS_PATH = '/projects/billing-service';

export function withAutomation(
  automation: Partial<ProjectAutomation>,
): ListedProject {
  return {
    ...githubWithToken,
    automation: { ...githubWithToken.automation, ...automation },
    milestones: someMilestones,
  };
}

export function listOf(
  project: () => ListedProject,
  refreshSeconds = 3600,
): LoadProjects {
  return () =>
    Promise.resolve({
      status: 'ok',
      refreshSeconds,
      secretKey: true,
      projects: [project()],
      pendingRemotes: [],
      noRemote: null,
    });
}

export function automationAnswer(
  outcome: SaveAutomationOutcome,
): SaveAutomation {
  return () => Promise.resolve(outcome);
}

export function pendingAutomation(): SaveAutomation {
  return () => new Promise<SaveAutomationOutcome>(() => undefined);
}

export function automationServer(start: ListedProject): {
  loadProjects: LoadProjects;
  saveAutomation: SaveAutomation;
} {
  let current = start;
  return {
    loadProjects: listOf(() => current),
    saveAutomation: (_, settings) => {
      const automation: ProjectAutomation = {
        ...current.automation,
        ...settings,
        runnerLabels: [
          ...new Set(settings.runnerLabels.map((label) => label.toLowerCase())),
        ].toSorted(),
        priorityLabels: priorityLabels(settings.priorityLabels),
        model: storedModel(settings.model, current.automation.agent),
      };
      current = { ...current, automation };
      return Promise.resolve({ status: 'saved', automation });
    },
  };
}
