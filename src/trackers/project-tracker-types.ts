import { FACTORY_FILE } from '../team/token-check.ts';
import type {
  ProjectRef,
  TrackerKind,
  TrackerRefusal,
} from './connection-types.ts';

export const FLOW_STATES = [
  'ready',
  'working',
  'needs_spec',
  'review',
  'blocked',
] as const;

export type FlowState = (typeof FLOW_STATES)[number];

export interface ProjectTrackerFactory {
  kind: string | null;
  team: string | null;
  project: string | null;
  label: string | null;
  done: string | null;
  states: Record<FlowState, string | null>;
}

export interface ProjectTracker {
  status: 'ok';
  refreshSeconds: number;
  connection: {
    id: number;
    name: string;
    kind: TrackerKind;
    site: string;
  } | null;
  team: string | null;
  effectiveTeam: string | null;
  project: { id: string; name: string } | null;
  label: string | null;
  ownToken: {
    setAt: string;
    setBy: { id: number; name: string } | null;
  } | null;
  factory: ProjectTrackerFactory | null;
  unclosed: string[];
}

export type ProjectTrackerResponse =
  ProjectTracker | { status: 'unreachable'; refreshSeconds: number };

export interface MissingState {
  key: FlowState | 'done';
  name: string;
}

export const CONNECTION_FIELD =
  'Connection must be null or the id of a connection';
export const TEAM_TYPE = 'Team must be text or null';
export const PROJECT_FIELD =
  'Project must be the id of a Linear project, of 1 to 200 characters, or null';
export const LABEL_FIELD = 'Label must be text of 1 to 80 characters, or null';
export const TOKEN_TYPE = 'Token must be text or null';

export const CONNECTION_NOT_FOUND: TrackerRefusal = {
  error: 'CONNECTION_NOT_FOUND',
  message: 'No connection has this id.',
  field: 'connection',
};

export const NOT_COLLECTED: TrackerRefusal = {
  error: 'NOT_COLLECTED',
  message: 'Collect the project once before choosing its tracker.',
};

export const JOBS_RUNNING: TrackerRefusal = {
  error: 'JOBS_RUNNING',
  message: "Wait for the project's queued and running jobs to end.",
};

export const FACTORY_NOT_LINEAR: TrackerRefusal = {
  error: 'FACTORY_NOT_LINEAR',
  message: `${FACTORY_FILE} does not set tracker.kind to linear.`,
};

export const JIRA_PROJECT_FIELD = 'Jira trackers have no project filter';
export const JIRA_LABEL_SPACES = 'Jira labels cannot contain spaces';
export const JIRA_TOKEN_FIELD =
  "Jira trackers use their connection's email and API token";

export const FACTORY_NOT_JIRA: TrackerRefusal = {
  error: 'FACTORY_NOT_JIRA',
  message: `${FACTORY_FILE} does not set tracker.kind to jira.`,
};

export const JIRA_PROJECT_MISMATCH: TrackerRefusal = {
  error: 'PROJECT_MISMATCH',
  message: `${FACTORY_FILE} sets tracker.project, which Jira trackers do not use.`,
};

export function teamMismatch(written: string, team: string): TrackerRefusal {
  return {
    error: 'TEAM_MISMATCH',
    message: `${FACTORY_FILE} sets tracker.team to ${written}, not ${team}.`,
  };
}

export function labelMismatch(
  written: string,
  label: string | null,
): TrackerRefusal {
  return {
    error: 'LABEL_MISMATCH',
    message: `${FACTORY_FILE} sets tracker.label to ${written}, not ${label ?? 'no label'}.`,
  };
}

export function projectMismatch(
  written: string,
  project: string | null,
): TrackerRefusal {
  return {
    error: 'PROJECT_MISMATCH',
    message: `${FACTORY_FILE} sets tracker.project to ${written}, not ${project ?? 'no project'}.`,
  };
}

export function noProject(team: string, id: string): TrackerRefusal {
  return {
    error: 'NO_PROJECT',
    message: `Linear team ${team} has no project ${id}.`,
  };
}

export function noLabel(label: string): TrackerRefusal {
  return { error: 'NO_LABEL', message: `Linear has no label ${label}.` };
}

export function missingStates(
  team: string,
  missing: MissingState[],
  scope = 'Linear team',
): TrackerRefusal & { missing: MissingState[] } {
  const names = [...new Set(missing.map(({ name }) => name))];
  return {
    error: 'MISSING_STATES',
    message: `${scope} ${team} has no status for: ${names.join(', ')}.`,
    missing,
  };
}

function byName(projects: readonly ProjectRef[]): ProjectRef[] {
  return [...projects].sort((left, right) =>
    left.name.localeCompare(right.name, 'en', { sensitivity: 'base' }),
  );
}

export function connectionInUse(
  projects: readonly ProjectRef[],
): TrackerRefusal & { projects: ProjectRef[] } {
  const sorted = byName(projects);
  return {
    error: 'CONNECTION_IN_USE',
    message: `Projects use this connection: ${sorted.map(({ name }) => name).join(', ')}.`,
    projects: sorted,
  };
}
