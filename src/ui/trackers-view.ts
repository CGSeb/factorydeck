import { byConnectionName } from '../trackers/connection-order.ts';
import {
  TRACKER_KINDS,
  type TrackerKind,
} from '../trackers/connection-types.ts';
import type { SelectOption } from './components/Select.tsx';
import { formatCount } from './format.ts';
import {
  JIRA_TOKEN_URL,
  LINEAR_KEY_URL,
  OPENS_IN_NEW_TAB,
} from './token-links.ts';
import {
  TRACKER_INPUT_FIELDS,
  type TrackerChanges,
  type TrackerField,
  type TrackerConnection,
  type TrackerInput,
} from './trackers-api.ts';

export const TRACKERS_TITLE = 'Issue trackers';
export const TRACKERS_REFUSED = 'Only managers can manage issue trackers.';
export const NO_TRACKER =
  'No issue tracker yet. Add a connection to collect tickets from Linear or Jira.';
export const NO_SECRET_KEY_MESSAGE =
  'Set FACTORYDECK_SECRET_KEY on the server to store tracker keys.';
export const ADD_CONNECTION = 'Add a connection';
export const LINEAR_KEY_LINK = 'Create a personal Linear API key';
export const JIRA_TOKEN_LINK = 'Create a Jira API token';
export const LINEAR_KEY_HINT = `${LINEAR_KEY_LINK}${OPENS_IN_NEW_TAB} in Settings › Security & access.`;
export const JIRA_TOKEN_HINT = `${JIRA_TOKEN_LINK}${OPENS_IN_NEW_TAB} at id.atlassian.com › Security › API tokens, signed in with this email.`;
export const SAVE = 'Save';
export const CHECKING_WITH_LINEAR = 'Checking with Linear…';
export const CHECKING_WITH_JIRA = 'Checking with Jira…';
export const CANCEL = 'Cancel';
export const REMOVED_ACCOUNT = 'a removed account';
export const KIND = 'Kind';

const KIND_LABELS: Readonly<Record<TrackerKind, string>> = {
  linear: 'Linear',
  jira: 'Jira',
};

export function kindLabel(kind: TrackerKind): string {
  return KIND_LABELS[kind];
}

export const KIND_OPTIONS: readonly SelectOption<TrackerKind>[] =
  TRACKER_KINDS.map((kind) => ({ value: kind, label: kindLabel(kind) }));

export interface KeyHelp {
  link: string;
  href: string;
  rest: string;
}

const KEY_HELP: Readonly<Record<TrackerKind, KeyHelp>> = {
  linear: {
    link: LINEAR_KEY_LINK,
    href: LINEAR_KEY_URL,
    rest: ' in Settings › Security & access.',
  },
  jira: {
    link: JIRA_TOKEN_LINK,
    href: JIRA_TOKEN_URL,
    rest: ' at id.atlassian.com › Security › API tokens, signed in with this email.',
  },
};

export function keyHelp(kind: TrackerKind): KeyHelp {
  return KEY_HELP[kind];
}

export function keyLine(kind: TrackerKind): string {
  const { link, rest } = KEY_HELP[kind];
  return `${link}${OPENS_IN_NEW_TAB}${rest}`;
}

const CHECKING: Readonly<Record<TrackerKind, string>> = {
  linear: CHECKING_WITH_LINEAR,
  jira: CHECKING_WITH_JIRA,
};

export function checkingWith(kind: TrackerKind): string {
  return CHECKING[kind];
}

export function siteText({ site }: TrackerConnection): string {
  return site.replace(/^https:\/\//, '');
}

export function siteLine(connection: TrackerConnection): string {
  return `Site: ${siteText(connection)}`;
}

export function keyOwnerText({ kind, email }: TrackerConnection): string {
  if (kind === 'linear') return 'Key';
  return email === null ? 'API token' : `API token of ${email}`;
}

export function trackersSummary(count: number): string {
  if (count === 0) return 'No connection';
  return `${formatCount(count)} connection${count === 1 ? '' : 's'}`;
}

export function keySetByName({ tokenSetBy }: TrackerConnection): string {
  return tokenSetBy === null ? REMOVED_ACCOUNT : tokenSetBy.name;
}

const REQUIRED: Readonly<Record<TrackerKind, readonly TrackerField[]>> = {
  linear: ['name', 'team', 'token'],
  jira: ['name', 'site', 'email', 'team', 'token'],
};

function filled(value: string): boolean {
  return value.trim() !== '';
}

export function canSave(values: TrackerInput): boolean {
  return REQUIRED[values.kind].every((field) => filled(values[field]));
}

export const EMPTY_TRACKER: TrackerInput = {
  kind: 'linear',
  name: '',
  site: '',
  email: '',
  team: '',
  token: '',
};

export function withKind(
  values: TrackerInput,
  kind: TrackerKind,
): TrackerInput {
  return { ...EMPTY_TRACKER, kind, name: values.name };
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
export const KEEP_TOKEN_HINT = 'Leave empty to keep the current token';

const KEEP_HINTS: Readonly<Record<TrackerKind, string>> = {
  linear: KEEP_KEY_HINT,
  jira: KEEP_TOKEN_HINT,
};

export function keepKeyHint(kind: TrackerKind): string {
  return KEEP_HINTS[kind];
}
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
  return {
    ...EMPTY_TRACKER,
    kind: connection.kind,
    name: connection.name,
    email: connection.email ?? '',
    team: connection.defaultScope,
  };
}

function emailChange(
  connection: TrackerConnection,
  email: string,
): TrackerChanges {
  if (connection.kind !== 'jira') return {};
  return email.trim().toLowerCase() === (connection.email ?? '')
    ? {}
    : { email };
}

export function trackerChanges(
  connection: TrackerConnection,
  { name, email, team, token }: TrackerInput,
): TrackerChanges {
  return {
    ...(name.trim() === connection.name ? {} : { name }),
    ...emailChange(connection, email),
    ...(team.trim().toUpperCase() === connection.defaultScope ? {} : { team }),
    ...(filled(token) ? { token } : {}),
  };
}

export function hasChanges(changes: TrackerChanges): boolean {
  return Object.keys(changes).length > 0;
}

export function checksWithTracker(changes: TrackerChanges): boolean {
  return (
    changes.email !== undefined ||
    changes.team !== undefined ||
    changes.token !== undefined
  );
}

export function anyTyped(values: TrackerInput): boolean {
  return TRACKER_INPUT_FIELDS.some((field) => filled(values[field]));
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
  type: 'text' | 'email' | 'password';
  autoComplete: string;
  placeholder?: string;
}

const NAME_FIELD: TrackerFieldSpec = {
  field: 'name',
  label: 'Name',
  type: 'text',
  autoComplete: 'off',
};

const LINEAR_FIELDS: readonly TrackerFieldSpec[] = [
  NAME_FIELD,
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

const JIRA_SITE_FIELD: TrackerFieldSpec = {
  field: 'site',
  label: 'Site',
  type: 'text',
  autoComplete: 'off',
  placeholder: 'acme.atlassian.net',
};

const JIRA_FIELDS: readonly TrackerFieldSpec[] = [
  NAME_FIELD,
  JIRA_SITE_FIELD,
  { field: 'email', label: 'Email', type: 'email', autoComplete: 'off' },
  {
    field: 'team',
    label: 'Default project',
    type: 'text',
    autoComplete: 'off',
    placeholder: 'ABC',
  },
  {
    field: 'token',
    label: 'API token',
    type: 'password',
    autoComplete: 'new-password',
  },
];

export function trackerFields(
  kind: TrackerKind,
  editing: boolean,
): readonly TrackerFieldSpec[] {
  if (kind === 'linear') return LINEAR_FIELDS;
  return editing
    ? JIRA_FIELDS.filter((spec) => spec !== JIRA_SITE_FIELD)
    : JIRA_FIELDS;
}

export function trackerRowKey(id: number): string {
  return `tracker:${String(id)}`;
}
