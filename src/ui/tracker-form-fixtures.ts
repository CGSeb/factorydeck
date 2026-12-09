import type {
  LoadTrackerOptions,
  OptionsLoad,
  ProjectTracker,
} from './project-tracker-api.ts';
import {
  jiraTracker,
  linearFactory,
  linearTracker,
  optionsOf,
} from './project-tracker-fixtures.ts';
import type {
  SaveProjectTracker,
  SaveTrackerChoice,
  TrackerBody,
} from './project-tracker-save.ts';
import type { StoryGate } from './story-gate.ts';

export const JOBS_RUNNING =
  "Wait for the project's queued and running jobs to end.";
export const BAD_TOKEN = 'Linear refused this API key.';
export const CONFIRM_TITLE = "Change the project's issue tracker?";
export const CHECKING = 'Checking with Linear…';

export const editedTracker = linearTracker({
  team: 'ENG',
  project: { id: 'project-web', name: 'Web app' },
  label: 'agent',
  ownToken: { setAt: '2026-03-12T10:00:00Z', setBy: { id: 1, name: 'Ada' } },
  factory: { ...linearFactory, project: 'Web app', label: 'agent' },
});

export function savedAs(
  tracker: (body: TrackerBody) => ProjectTracker,
): SaveProjectTracker {
  return (_id, body) =>
    Promise.resolve({ status: 'saved', tracker: tracker(body) });
}

export function refusedWith(outcome: SaveTrackerChoice): SaveProjectTracker {
  return () => Promise.resolve(outcome);
}

export function pendingTrackerSave(): SaveProjectTracker {
  return () => new Promise<SaveTrackerChoice>(() => undefined);
}

export function heldOptions(
  gate: StoryGate,
  answer: OptionsLoad = optionsOf(),
): LoadTrackerOptions {
  return async () => {
    await gate.passed();
    return answer;
  };
}

export function trackerFromBody(body: TrackerBody): ProjectTracker {
  return linearTracker({
    connection: {
      id: body.connection,
      name: body.connection === 2 ? 'acme' : 'Support desk',
      kind: 'linear',
      site: 'acme',
    },
    team: body.team,
    effectiveTeam: body.team ?? 'ENG',
    project:
      body.project === null ? null : { id: body.project, name: 'Web app' },
    label: body.label,
  });
}

export const JIRA_BAD_TOKEN = 'Jira refused this email and API token.';
export const CHECKING_JIRA = 'Checking with Jira…';

export function jiraTrackerFromBody(body: TrackerBody): ProjectTracker {
  return jiraTracker({
    connection: {
      id: body.connection,
      name: 'Jira desk',
      kind: 'jira',
      site: 'https://acme.atlassian.net',
    },
    team: body.team,
    effectiveTeam: body.team ?? 'ABC',
    label: body.label,
  });
}
