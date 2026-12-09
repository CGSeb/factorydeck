import type {
  LinearOptions,
  LoadProjectTracker,
  LoadTrackerOptions,
  OptionsLoad,
  ProjectTracker,
  ProjectTrackerFactory,
  SwitchOutcome,
  SwitchToGitHost,
  TrackerLoad,
} from './project-tracker-api.ts';

export const linearFactory: ProjectTrackerFactory = {
  kind: 'linear',
  team: null,
  project: null,
  label: null,
  done: null,
  states: {
    ready: 'Todo',
    working: 'In Progress',
    needs_spec: 'Needs spec',
    review: 'In Review',
    blocked: 'Blocked',
  },
};

export const gitHostFactory: ProjectTrackerFactory = {
  kind: null,
  team: null,
  project: null,
  label: null,
  done: null,
  states: {
    ready: null,
    working: null,
    needs_spec: null,
    review: null,
    blocked: null,
  },
};

export function gitHostTracker(
  factory: ProjectTrackerFactory | null = gitHostFactory,
): ProjectTracker {
  return {
    status: 'ok',
    refreshSeconds: 3600,
    connection: null,
    team: null,
    effectiveTeam: null,
    project: null,
    label: null,
    ownToken: null,
    factory,
    unclosed: [],
  };
}

export function linearTracker(
  overrides: Partial<ProjectTracker> = {},
): ProjectTracker {
  return {
    status: 'ok',
    refreshSeconds: 3600,
    connection: { id: 2, name: 'acme', kind: 'linear', site: 'acme' },
    team: null,
    effectiveTeam: 'ENG',
    project: null,
    label: null,
    ownToken: null,
    factory: linearFactory,
    unclosed: [],
    ...overrides,
  };
}

export const teamStates: LinearOptions['states'] = [
  { name: 'Backlog', type: 'backlog' },
  { name: 'Todo', type: 'unstarted' },
  { name: 'In Progress', type: 'started' },
  { name: 'Needs spec', type: 'unstarted' },
  { name: 'In Review', type: 'started' },
  { name: 'Blocked', type: 'started' },
  { name: 'Done', type: 'completed' },
];

export const noCompleted = teamStates.filter(
  ({ type }) => type !== 'completed',
);

export function trackerLoaderOf(load: TrackerLoad): LoadProjectTracker {
  return () => Promise.resolve(load);
}

export function pendingTracker(): LoadProjectTracker {
  return () => new Promise<TrackerLoad>(() => undefined);
}

export const linearOptions: LinearOptions = {
  teams: [
    { key: 'ENG', name: 'Engineering' },
    { key: 'OPS', name: 'Operations' },
  ],
  projects: [
    { id: 'project-api', name: 'API' },
    { id: 'project-web', name: 'Web app' },
  ],
  labels: [{ name: 'agent' }, { name: 'backend' }],
  states: teamStates,
};

export function optionsOf(changes: Partial<LinearOptions> = {}): OptionsLoad {
  return { status: 'ok', ...linearOptions, ...changes };
}

export function optionsLoaderOf(
  load: OptionsLoad = optionsOf(),
): LoadTrackerOptions {
  return () => Promise.resolve(load);
}

export function switcherOf(outcome: SwitchOutcome): SwitchToGitHost {
  return () => Promise.resolve(outcome);
}

export const jiraFactory: ProjectTrackerFactory = {
  kind: 'jira',
  team: null,
  project: null,
  label: null,
  done: null,
  states: {
    ready: 'To Do',
    working: 'In Progress',
    needs_spec: 'Needs spec',
    review: 'In Review',
    blocked: 'Blocked',
  },
};

export function jiraTracker(
  overrides: Partial<ProjectTracker> = {},
): ProjectTracker {
  return {
    status: 'ok',
    refreshSeconds: 3600,
    connection: {
      id: 4,
      name: 'Jira desk',
      kind: 'jira',
      site: 'https://acme.atlassian.net',
    },
    team: null,
    effectiveTeam: 'ABC',
    project: null,
    label: null,
    ownToken: null,
    factory: jiraFactory,
    unclosed: [],
    ...overrides,
  };
}

export const jiraStates: LinearOptions['states'] = [
  { name: 'Blocked', type: 'indeterminate' },
  { name: 'Done', type: 'done' },
  { name: 'In Progress', type: 'indeterminate' },
  { name: 'In Review', type: 'indeterminate' },
  { name: 'Needs spec', type: 'new' },
  { name: 'To Do', type: 'new' },
];

export const noDoneCategory = jiraStates.filter(({ type }) => type !== 'done');

export const jiraOptions: LinearOptions = {
  teams: [
    { key: 'ABC', name: 'Alpha' },
    { key: 'OPS', name: 'Operations' },
  ],
  projects: [],
  labels: [{ name: 'agent' }, { name: 'backend' }],
  states: jiraStates,
};

export function jiraOptionsOf(
  changes: Partial<LinearOptions> = {},
): OptionsLoad {
  return { status: 'ok', ...jiraOptions, ...changes };
}
