import type { TrackerKind } from '../trackers/connection-types.ts';
import type {
  FlowState,
  LinearOptions,
  ProjectTracker,
  ProjectTrackerFactory,
} from './project-tracker-api.ts';
import type { MissingKey, TrackerBody } from './project-tracker-save.ts';
import {
  FACTORY_FILE,
  FACTORY_NOT_JIRA,
  FACTORY_NOT_LINEAR,
  FLOW_LABELS,
  JIRA_HAS_NO_PROJECT,
  NOT_SET,
  missingIn,
  teamOf,
} from './project-tracker-view.ts';
import type { TrackerFormValues } from './tracker-form-view.ts';

const FLOW_ORDER: readonly FlowState[] = [
  'ready',
  'working',
  'needs_spec',
  'review',
  'blocked',
];

export interface FormStateLine {
  key: MissingKey;
  text: string;
  mark: { text: string; missing: boolean } | undefined;
}

export interface Chosen {
  team: string;
  project: string | null;
  label: string | null;
}

export function inTeam(team: string): string {
  return `In ${team}`;
}

export function addStatusesToTeam(
  team: string,
  kind: TrackerKind = 'linear',
): string {
  return `Add these statuses to the ${teamOf(kind, team)}, or change issues.labels in ${FACTORY_FILE}.`;
}

function lineOf(
  key: MissingKey,
  label: string,
  status: string | null,
  marks: {
    team: string;
    names: ReadonlySet<string> | undefined;
    refused: ReadonlySet<MissingKey>;
  },
): FormStateLine {
  const { team, names, refused } = marks;
  const missing =
    refused.has(key) ||
    (names !== undefined && (status === null || !names.has(status)));
  const known = names !== undefined || refused.has(key);
  return {
    key,
    text: `${label} → ${status ?? NOT_SET}`,
    mark: known
      ? { text: missing ? missingIn(team) : inTeam(team), missing }
      : undefined,
  };
}

export function formStateLines(
  factory: ProjectTrackerFactory,
  team: string,
  states: LinearOptions['states'] | undefined,
  refused: readonly MissingKey[] = [],
): FormStateLine[] {
  const marks = {
    team,
    names:
      states === undefined
        ? undefined
        : new Set(states.map(({ name }) => name)),
    refused: new Set(refused),
  };
  const lines = FLOW_ORDER.map((key) =>
    lineOf(key, FLOW_LABELS[key], factory.states[key], marks),
  );
  if (factory.done !== null) {
    lines.push(lineOf('done', 'Done', factory.done, marks));
  }
  return lines;
}

function teamMismatch(written: string | null, team: string): string[] {
  if (written === null || written.toUpperCase() === team.toUpperCase()) {
    return [];
  }
  return [`${FACTORY_FILE} sets tracker.team to ${written}, not ${team}.`];
}

function labelMismatch(written: string | null, label: string | null): string[] {
  if (written === null || written === label) return [];
  return [
    `${FACTORY_FILE} sets tracker.label to ${written}, not ${label ?? 'no label'}.`,
  ];
}

function jiraRefusals(
  factory: ProjectTrackerFactory,
  { team, label }: Chosen,
): string[] {
  if (factory.kind !== 'jira') return [FACTORY_NOT_JIRA];
  return [
    ...teamMismatch(factory.team, team),
    ...labelMismatch(factory.label, label),
    ...(factory.project === null ? [] : [JIRA_HAS_NO_PROJECT]),
  ];
}

export function factoryRefusals(
  factory: ProjectTrackerFactory,
  chosen: Chosen,
  kind: TrackerKind = 'linear',
): string[] {
  if (kind === 'jira') return jiraRefusals(factory, chosen);
  const { team, project, label } = chosen;
  if (factory.kind !== 'linear') return [FACTORY_NOT_LINEAR];
  const projectDiffers =
    factory.project !== null && factory.project !== project;
  return [
    ...teamMismatch(factory.team, team),
    ...(projectDiffers
      ? [
          `${FACTORY_FILE} sets tracker.project to ${factory.project}, not ${project ?? 'no project'}.`,
        ]
      : []),
    ...labelMismatch(factory.label, label),
  ];
}

function orNull(value: string): string | null {
  return value === '' ? null : value;
}

export function trackerBody(
  values: TrackerFormValues,
  kind: TrackerKind = 'linear',
): TrackerBody {
  const body: TrackerBody = {
    connection: values.connection,
    team: orNull(values.team),
    project: kind === 'jira' ? null : orNull(values.project),
    label: orNull(values.label),
  };
  if (kind === 'jira') return body;
  if (values.removeKey) return { ...body, token: null };
  const token = values.token.trim();
  return token === '' ? body : { ...body, token };
}

export function changesTracker(
  tracker: ProjectTracker,
  values: TrackerFormValues,
  team: string,
): boolean {
  return (
    tracker.connection?.id !== values.connection ||
    tracker.effectiveTeam !== team ||
    (tracker.project?.id ?? '') !== values.project ||
    (tracker.label ?? '') !== values.label
  );
}

export interface FormChecks {
  lines: FormStateLine[];
  refusals: string[];
  blocked: boolean;
  changesTracker: boolean;
}

export interface CheckedForm {
  values: TrackerFormValues;
  team: string;
  states: LinearOptions['states'] | undefined;
  project: string | null;
  refused: readonly MissingKey[];
  kind?: TrackerKind | undefined;
}

export function trackerFormChecks(
  tracker: ProjectTracker,
  form: CheckedForm,
): FormChecks {
  const { values, team, kind = 'linear' } = form;
  const changes = changesTracker(tracker, values, team);
  const { factory } = tracker;
  if (factory === null) {
    return { lines: [], refusals: [], blocked: true, changesTracker: changes };
  }
  const lines = formStateLines(factory, team, form.states, form.refused);
  const missing = lines.some(({ mark }) => mark?.missing === true);
  const refusals = [
    ...factoryRefusals(
      factory,
      { team, project: form.project, label: orNull(values.label) },
      kind,
    ),
    ...(missing ? [addStatusesToTeam(team, kind)] : []),
  ];
  return {
    lines,
    refusals,
    blocked: refusals.length > 0,
    changesTracker: changes,
  };
}
