import type {
  FlowState,
  LinearOptions,
  ProjectTracker,
  ProjectTrackerFactory,
} from './project-tracker-api.ts';
import type { MissingKey, TrackerBody } from './project-tracker-save.ts';
import {
  FACTORY_FILE,
  FACTORY_NOT_LINEAR,
  FLOW_LABELS,
  NOT_SET,
  missingIn,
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

export function addStatusesToTeam(team: string): string {
  return `Add these statuses to the Linear team ${team}, or change issues.labels in ${FACTORY_FILE}.`;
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

export function factoryRefusals(
  factory: ProjectTrackerFactory,
  { team, project, label }: Chosen,
): string[] {
  if (factory.kind !== 'linear') return [FACTORY_NOT_LINEAR];
  const refusals: string[] = [];
  if (
    factory.team !== null &&
    factory.team.toUpperCase() !== team.toUpperCase()
  ) {
    refusals.push(
      `${FACTORY_FILE} sets tracker.team to ${factory.team}, not ${team}.`,
    );
  }
  if (factory.project !== null && factory.project !== project) {
    refusals.push(
      `${FACTORY_FILE} sets tracker.project to ${factory.project}, not ${project ?? 'no project'}.`,
    );
  }
  if (factory.label !== null && factory.label !== label) {
    refusals.push(
      `${FACTORY_FILE} sets tracker.label to ${factory.label}, not ${label ?? 'no label'}.`,
    );
  }
  return refusals;
}

function orNull(value: string): string | null {
  return value === '' ? null : value;
}

export function trackerBody(values: TrackerFormValues): TrackerBody {
  const body: TrackerBody = {
    connection: values.connection,
    team: orNull(values.team),
    project: orNull(values.project),
    label: orNull(values.label),
  };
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
}

export function trackerFormChecks(
  tracker: ProjectTracker,
  form: CheckedForm,
): FormChecks {
  const { values, team } = form;
  const changes = changesTracker(tracker, values, team);
  const { factory } = tracker;
  if (factory === null) {
    return { lines: [], refusals: [], blocked: true, changesTracker: changes };
  }
  const lines = formStateLines(factory, team, form.states, form.refused);
  const missing = lines.some(({ mark }) => mark?.missing === true);
  const refusals = [
    ...factoryRefusals(factory, {
      team,
      project: form.project,
      label: orNull(values.label),
    }),
    ...(missing ? [addStatusesToTeam(team)] : []),
  ];
  return {
    lines,
    refusals,
    blocked: refusals.length > 0,
    changesTracker: changes,
  };
}
