import { byConnectionName } from '../trackers/connection-order.ts';
import type { TrackerKind } from '../trackers/connection-types.ts';
import { formatCount } from './format.ts';
import type { TrackerConnection, TrackerInput } from './trackers-api.ts';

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
