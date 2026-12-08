import type { SelectOption } from './components/Select.tsx';
import type {
  LinearOptions,
  ProjectTracker,
  ProjectTrackerFactory,
} from './project-tracker-api.ts';
import { ANY } from './project-tracker-view.ts';
import type { TrackerConnection } from './trackers-api.ts';

export const USE_CONNECTION = 'Use a tracker connection';
export const EDIT = 'Edit';
export const NO_CONNECTION = 'No issue tracker connection yet.';
export const ADD_ONE = 'Add one';
export const TRACKERS_HREF = '/trackers';
export const NEEDS_SECRET_KEY =
  'FactoryDeck needs FACTORYDECK_SECRET_KEY to keep tracker keys.';
export const COLLECT_FIRST =
  'Collect the project once before choosing its tracker.';
export const SAVE = 'Save';
export const CHECKING_LINEAR = 'Checking with Linear…';
export const OWN_KEY = 'Own API key';
export const REMOVE_KEY = "Remove the project's key";
export const USE_CONNECTION_KEY = "Leave empty to use the connection's key";
export const KEEP_PROJECT_KEY = "Leave empty to keep the project's key";
export const CONFIRM_TITLE = "Change the project's issue tracker?";
export const CONFIRM_TEXT =
  "The project's collected tickets will be read again from Linear. Collected issues of the old tracker are removed from FactoryDeck.";
export const SAVE_AND_READ = 'Save and read again';
export const LEAVE_TRACKER = 'Leave without saving the issue tracker?';
export const TRACKER_LOST = 'Your changes to the issue tracker are lost.';

export interface TrackerFormValues {
  connection: number;
  team: string;
  project: string;
  label: string;
  token: string;
  removeKey: boolean;
}

type Option = SelectOption<string>;

const FACTORY_PROJECT = 'factory:';

function notFound(value: string, name: string, disabled = false): Option {
  return {
    value,
    label: `${name} (not found)`,
    ...(disabled ? { disabled } : {}),
  };
}

export function connectionOf(
  connections: readonly TrackerConnection[],
  id: number,
): TrackerConnection | undefined {
  return connections.find((connection) => connection.id === id);
}

export function effectiveTeam(
  values: TrackerFormValues,
  connections: readonly TrackerConnection[],
): string {
  if (values.team !== '') return values.team;
  return connectionOf(connections, values.connection)?.defaultScope ?? '';
}

export function connectionOptions(
  connections: readonly TrackerConnection[],
  tracker: ProjectTracker,
): Option[] {
  const listed = connections.map(({ id, name }) => ({
    value: String(id),
    label: name,
  }));
  const stored = tracker.connection;
  if (stored === null || connectionOf(connections, stored.id) !== undefined) {
    return listed;
  }
  return [{ value: String(stored.id), label: stored.name }, ...listed];
}

export function teamOptions(
  values: TrackerFormValues,
  connections: readonly TrackerConnection[],
  options: LinearOptions | undefined,
): Option[] {
  const scope = connectionOf(connections, values.connection)?.defaultScope;
  const teams = (options?.teams ?? []).map(({ key, name }) => ({
    value: key,
    label: `${key} · ${name}`,
  }));
  const chosen = values.team;
  const listed = teams.some(({ value }) => value === chosen);
  const plain = { value: chosen, label: chosen };
  const extra: Option[] =
    chosen === '' || listed
      ? []
      : [options === undefined ? plain : notFound(chosen, chosen)];
  return [
    { value: '', label: `Connection default (${scope ?? ''})` },
    ...extra,
    ...teams,
  ];
}

function storedProject(
  stored: ProjectTracker['project'],
  options: LinearOptions | undefined,
): Option[] {
  if (stored === null) return [];
  if (options === undefined) return [{ value: stored.id, label: stored.name }];
  return options.projects.some(({ id }) => id === stored.id)
    ? []
    : [notFound(stored.id, stored.name)];
}

function writtenProject(
  tracker: ProjectTracker,
  options: LinearOptions | undefined,
): Option[] {
  const written = tracker.factory?.project ?? null;
  if (
    options === undefined ||
    written === null ||
    written === tracker.project?.name ||
    options.projects.some(({ name }) => name === written)
  ) {
    return [];
  }
  return [notFound(`${FACTORY_PROJECT}${written}`, written, true)];
}

export function projectOptions(
  tracker: ProjectTracker,
  options: LinearOptions | undefined,
): Option[] {
  return [
    { value: '', label: ANY },
    ...storedProject(tracker.project, options),
    ...writtenProject(tracker, options),
    ...(options?.projects ?? []).map(({ id, name }) => ({
      value: id,
      label: name,
    })),
  ];
}

function missingLabels(
  tracker: ProjectTracker,
  values: TrackerFormValues,
  options: LinearOptions | undefined,
): Option[] {
  if (options === undefined) {
    return values.label === ''
      ? []
      : [{ value: values.label, label: values.label }];
  }
  const names = new Set(options.labels.map(({ name }) => name));
  const wanted = [tracker.label, tracker.factory?.label ?? null, values.label];
  return [...new Set(wanted)]
    .filter((name): name is string => name !== null && name !== '')
    .filter((name) => !names.has(name))
    .map((name) => notFound(name, name));
}

export function labelOptions(
  tracker: ProjectTracker,
  values: TrackerFormValues,
  options: LinearOptions | undefined,
): Option[] {
  return [
    { value: '', label: ANY },
    ...missingLabels(tracker, values, options),
    ...(options?.labels ?? []).map(({ name }) => ({
      value: name,
      label: name,
    })),
  ];
}

export function projectName(
  tracker: ProjectTracker,
  values: TrackerFormValues,
  options: LinearOptions | undefined,
): string | null {
  if (values.project === '') return null;
  const listed = options?.projects.find(({ id }) => id === values.project);
  if (listed !== undefined) return listed.name;
  if (tracker.project?.id === values.project) return tracker.project.name;
  return values.project;
}

export function startValues(
  tracker: ProjectTracker,
  connections: readonly TrackerConnection[],
): TrackerFormValues {
  const blank = { token: '', removeKey: false };
  if (tracker.connection !== null) {
    return {
      connection: tracker.connection.id,
      team: tracker.team ?? '',
      project: tracker.project?.id ?? '',
      label: tracker.label ?? '',
      ...blank,
    };
  }
  return {
    connection: connections[0]?.id ?? 0,
    team: tracker.factory?.team?.toUpperCase() ?? '',
    project: '',
    label: '',
    ...blank,
  };
}

export function fromFactory(
  factory: ProjectTrackerFactory | null,
  options: LinearOptions,
): Pick<TrackerFormValues, 'project' | 'label'> {
  const project = options.projects.find(
    ({ name }) => name === factory?.project,
  );
  const label = options.labels.some(({ name }) => name === factory?.label);
  return {
    project: project?.id ?? '',
    label: label ? (factory?.label ?? '') : '',
  };
}

export function keptLabel(label: string, options: LinearOptions): string {
  return options.labels.some(({ name }) => name === label) ? label : '';
}

export function differs(
  values: TrackerFormValues,
  initial: TrackerFormValues,
): boolean {
  return (
    values.connection !== initial.connection ||
    values.team !== initial.team ||
    values.project !== initial.project ||
    values.label !== initial.label ||
    values.token !== initial.token ||
    values.removeKey !== initial.removeKey
  );
}
