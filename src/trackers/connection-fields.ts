import { TRACKER_KINDS, type TrackerKind } from './connection-types.ts';

const MAX_NAME = 60;
const MAX_TOKEN = 512;
const TEAM_KEY = /^[A-Z][A-Z0-9]{0,9}$/;
const VISIBLE_ASCII = /^[!-~]+$/;

export const KIND_REQUIRED = 'Kind is required';
export const KIND_UNKNOWN = 'Kind must be linear or jira';
export const KIND_FIXED = 'The kind of a connection cannot change';
export const NAME_REQUIRED = 'Name is required';
export const NAME_LENGTH = 'Name must be at most 60 characters';
export const NAME_NUL = 'Name cannot contain a null character';
export const TEAM_REQUIRED = 'Team is required';
export const TEAM_FORMAT =
  'Team must be a team key: a capital letter, then up to 9 capital letters or digits';
export const TOKEN_REQUIRED = 'Token is required';
export const TOKEN_LENGTH = 'Token must be at most 512 characters';
export const TOKEN_CHARACTERS =
  'Token must hold only visible ASCII characters, without spaces';

export interface FieldError {
  ok: false;
  field: 'kind' | 'name' | 'team' | 'token';
  message: string;
}

type Field<T> = { ok: true; value: T } | FieldError;

export interface NewConnection {
  kind: TrackerKind;
  name: string;
  team: string;
  token: string;
}

export interface ConnectionChanges {
  name?: string;
  team?: string;
  token?: string;
}

function refused(field: FieldError['field'], message: string): FieldError {
  return { ok: false, field, message };
}

function kindField(value: unknown): Field<TrackerKind> {
  if (value === undefined) return refused('kind', KIND_REQUIRED);
  const kind = TRACKER_KINDS.find((known) => known === value);
  return kind === undefined
    ? refused('kind', KIND_UNKNOWN)
    : { ok: true, value: kind };
}

function nameField(value: unknown): Field<string> {
  if (typeof value !== 'string') return refused('name', NAME_REQUIRED);
  const name = value.trim();
  if (name === '') return refused('name', NAME_REQUIRED);
  if (Array.from(name).length > MAX_NAME) return refused('name', NAME_LENGTH);
  if (name.includes('\0')) return refused('name', NAME_NUL);
  return { ok: true, value: name };
}

export function teamField(value: unknown): Field<string> {
  if (typeof value !== 'string') return refused('team', TEAM_REQUIRED);
  const team = value.trim().toUpperCase();
  if (team === '') return refused('team', TEAM_REQUIRED);
  if (!TEAM_KEY.test(team)) return refused('team', TEAM_FORMAT);
  return { ok: true, value: team };
}

export function tokenField(value: unknown): Field<string> {
  if (typeof value !== 'string') return refused('token', TOKEN_REQUIRED);
  const token = value.trim();
  if (token === '') return refused('token', TOKEN_REQUIRED);
  if (Array.from(token).length > MAX_TOKEN) {
    return refused('token', TOKEN_LENGTH);
  }
  if (!VISIBLE_ASCII.test(token)) return refused('token', TOKEN_CHARACTERS);
  return { ok: true, value: token };
}

export function newConnectionFields(
  body: Record<string, unknown>,
): Field<NewConnection> {
  const kind = kindField(body['kind']);
  if (!kind.ok) return kind;
  const name = nameField(body['name']);
  if (!name.ok) return name;
  const team = teamField(body['team']);
  if (!team.ok) return team;
  const token = tokenField(body['token']);
  if (!token.ok) return token;
  return {
    ok: true,
    value: {
      kind: kind.value,
      name: name.value,
      team: team.value,
      token: token.value,
    },
  };
}

export function connectionChanges(
  body: Record<string, unknown>,
): Field<ConnectionChanges> {
  if ('kind' in body) return refused('kind', KIND_FIXED);
  const changes: ConnectionChanges = {};
  const fields = [
    ['name', nameField],
    ['team', teamField],
    ['token', tokenField],
  ] as const;
  for (const [key, read] of fields) {
    if (!(key in body)) continue;
    const field = read(body[key]);
    if (!field.ok) return field;
    changes[key] = field.value;
  }
  return { ok: true, value: changes };
}
