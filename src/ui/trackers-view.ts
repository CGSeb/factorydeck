import { byConnectionName } from '../trackers/connection-order.ts';
import type { TrackerKind } from '../trackers/connection-types.ts';
import { formatCount } from './format.ts';
import type {
  TrackerChanges,
  TrackerField,
  TrackerConnection,
  TrackerInput,
} from './trackers-api.ts';

export const TRACKERS_TITLE = 'Issue trackers';
export const TRACKERS_REFUSED = 'Only managers can manage issue trackers.';
export const NO_TRACKER =
  'No issue tracker yet. Add a connection to collect tickets from Linear.';
export const NO_SECRET_KEY_MESSAGE =
  'Set FACTORYDECK_SECRET_KEY on the server to store tracker keys.';
export const ADD_CONNECTION = 'Add a connection';
export const LINEAR_KEY_HINT =
  'Linear: create a personal API key in Settings › Security & access.';
export const SAVE = 'Save';
export const CHECKING_WITH_LINEAR = 'Checking with Linear…';
export const CANCEL = 'Cancel';
export const REMOVED_ACCOUNT = 'a removed account';

const KIND_LABELS: Readonly<Record<TrackerKind, string>> = {
  linear: 'Linear',
  jira: 'Jira',
};

export function kindLabel(kind: TrackerKind): string {
  return KIND_LABELS[kind];
}

export function trackersSummary(count: number): string {
  if (count === 0) return 'No connection';
  return `${formatCount(count)} connection${count === 1 ? '' : 's'}`;
}

export function keySetByName({ tokenSetBy }: TrackerConnection): string {
  return tokenSetBy === null ? REMOVED_ACCOUNT : tokenSetBy.name;
}

export function canSave({ name, team, token }: TrackerInput): boolean {
  return [name, team, token].every((value) => value.trim() !== '');
}

export function withAddedConnections(
  listed: readonly TrackerConnection[],
  added: readonly TrackerConnection[],
): TrackerConnection[] {
  const ids = new Set(listed.map(({ id }) => id));
  return [...listed, ...added.filter(({ id }) => !ids.has(id))].sort(
    byConnectionName,
  );
}

export function notListedYet(
  added: readonly TrackerConnection[],
  listed: readonly TrackerConnection[],
): readonly TrackerConnection[] {
  const ids = new Set(listed.map(({ id }) => id));
  const kept = added.filter(({ id }) => !ids.has(id));
  return kept.length === added.length ? added : kept;
}

export const EDIT = 'Edit';
export const SAVING = 'Saving…';
export const KEEP_KEY_HINT = 'Leave empty to keep the current key';
export const REMOVE = 'Remove';
export const REMOVING = 'Removing…';
export const REMOVE_TEXT =
  'Projects that use it must first switch to another tracker.';
export const LEAVE_CONNECTION = 'Leave without saving the connection?';
export const CONNECTION_NOT_SAVED =
  'The connection you are editing is not saved.';

export function editTitle(name: string): string {
  return `Edit ${name}`;
}

export function removeTitle(name: string): string {
  return `Remove the connection ${name}?`;
}

export function connectionValues(connection: TrackerConnection): TrackerInput {
  return { name: connection.name, team: connection.defaultScope, token: '' };
}

export function trackerChanges(
  connection: TrackerConnection,
  { name, team, token }: TrackerInput,
): TrackerChanges {
  return {
    ...(name.trim() === connection.name ? {} : { name }),
    ...(team.trim().toUpperCase() === connection.defaultScope ? {} : { team }),
    ...(token.trim() === '' ? {} : { token }),
  };
}

export function hasChanges(changes: TrackerChanges): boolean {
  return Object.keys(changes).length > 0;
}

export function checksWithLinear(changes: TrackerChanges): boolean {
  return changes.team !== undefined || changes.token !== undefined;
}

export function anyTyped({ name, team, token }: TrackerInput): boolean {
  return [name, team, token].some((value) => value.trim() !== '');
}

export function withChangedConnections(
  connections: readonly TrackerConnection[],
  edited: readonly TrackerConnection[],
  removed: readonly number[],
): TrackerConnection[] {
  const gone = new Set(removed);
  const latest = new Map(
    edited.map((connection) => [connection.id, connection]),
  );
  return connections
    .filter(({ id }) => !gone.has(id))
    .map((connection) => latest.get(connection.id) ?? connection)
    .sort(byConnectionName);
}

export interface TrackerFieldSpec {
  field: TrackerField;
  label: string;
  type: 'text' | 'password';
  autoComplete: string;
  placeholder?: string;
}

export const TRACKER_FIELDS: readonly TrackerFieldSpec[] = [
  { field: 'name', label: 'Name', type: 'text', autoComplete: 'off' },
  {
    field: 'team',
    label: 'Default team',
    type: 'text',
    autoComplete: 'off',
    placeholder: 'ENG',
  },
  {
    field: 'token',
    label: 'API key',
    type: 'password',
    autoComplete: 'new-password',
  },
];
