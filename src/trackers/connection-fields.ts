import { emailError } from '../auth/fields.ts';
import { TRACKER_KINDS, type TrackerKind } from './connection-types.ts';

const MAX_NAME = 60;
const MAX_TOKEN = 512;
export const TEAM_KEY = /^[A-Z][A-Z0-9]{0,9}$/;
const VISIBLE_ASCII = /^[!-~]+$/;
const SITE_FORMS = [
  /^([a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)$/,
  /^([a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)\.atlassian\.net$/,
  /^https:\/\/([a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)\.atlassian\.net\/?$/,
];

export const KIND_REQUIRED = 'Kind is required';
export const KIND_UNKNOWN = 'Kind must be linear or jira';
export const KIND_FIXED = 'The kind of a connection cannot change';
export const NAME_REQUIRED = 'Name is required';
export const NAME_LENGTH = 'Name must be at most 60 characters';
export const NAME_NUL = 'Name cannot contain a null character';
export const TEAM_REQUIRED = 'Team is required';
export const TEAM_FORMAT =
  'Team must be a team key: a capital letter, then up to 9 capital letters or digits';
export const SITE_REQUIRED = 'Site is required';
export const SITE_FORMAT =
  'Site must be a Jira Cloud site, such as acme.atlassian.net';
export const SITE_FIXED = 'The site of a connection cannot change';
export const PROJECT_KEY_REQUIRED = 'Project key is required';
export const PROJECT_KEY_UNDERSCORE =
  'Jira project keys with an underscore are not supported';
export const PROJECT_KEY_FORMAT =
  'Project key must be a Jira project key, such as ABC';
export const TOKEN_REQUIRED = 'Token is required';
export const TOKEN_LENGTH = 'Token must be at most 512 characters';
export const TOKEN_CHARACTERS =
  'Token must hold only visible ASCII characters, without spaces';

export interface FieldError {
  ok: false;
  field: 'kind' | 'name' | 'site' | 'email' | 'team' | 'token';
  message: string;
}

type Field<T> = { ok: true; value: T } | FieldError;

export type NewConnection =
  | { kind: 'linear'; name: string; team: string; token: string }
  | {
      kind: 'jira';
      name: string;
      site: string;
      email: string;
      team: string;
      token: string;
    };

export interface ConnectionChanges {
  name?: string;
  email?: string;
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

export function siteField(value: unknown): Field<string> {
  if (typeof value !== 'string') return refused('site', SITE_REQUIRED);
  const site = value.trim().toLowerCase();
  if (site === '') return refused('site', SITE_REQUIRED);
  for (const form of SITE_FORMS) {
    const name = form.exec(site)?.[1];
    if (name !== undefined) {
      return { ok: true, value: `https://${name}.atlassian.net` };
    }
  }
  return refused('site', SITE_FORMAT);
}

export function emailField(value: unknown): Field<string> {
  const message = emailError(value);
  if (message !== undefined) return refused('email', message);
  return { ok: true, value: String(value).trim().toLowerCase() };
}

export function jiraProjectField(value: unknown): Field<string> {
  if (typeof value !== 'string') return refused('team', PROJECT_KEY_REQUIRED);
  const key = value.trim().toUpperCase();
  if (key === '') return refused('team', PROJECT_KEY_REQUIRED);
  if (key.includes('_')) return refused('team', PROJECT_KEY_UNDERSCORE);
  if (!TEAM_KEY.test(key)) return refused('team', PROJECT_KEY_FORMAT);
  return { ok: true, value: key };
}

function scopeField(kind: TrackerKind): (value: unknown) => Field<string> {
  return kind === 'jira' ? jiraProjectField : teamField;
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
  if (kind.value === 'linear') {
    const team = teamField(body['team']);
    if (!team.ok) return team;
    const token = tokenField(body['token']);
    if (!token.ok) return token;
    return {
      ok: true,
      value: {
        kind: 'linear',
        name: name.value,
        team: team.value,
        token: token.value,
      },
    };
  }
  const site = siteField(body['site']);
  if (!site.ok) return site;
  const email = emailField(body['email']);
  if (!email.ok) return email;
  const team = jiraProjectField(body['team']);
  if (!team.ok) return team;
  const token = tokenField(body['token']);
  if (!token.ok) return token;
  return {
    ok: true,
    value: {
      kind: 'jira',
      name: name.value,
      site: site.value,
      email: email.value,
      team: team.value,
      token: token.value,
    },
  };
}

export function connectionChanges(
  body: Record<string, unknown>,
  kind: TrackerKind,
): Field<ConnectionChanges> {
  if ('kind' in body) return refused('kind', KIND_FIXED);
  const changes: ConnectionChanges = {};
  const name = 'name' in body ? nameField(body['name']) : undefined;
  if (name !== undefined && !name.ok) return name;
  if (name !== undefined) changes.name = name.value;
  if ('site' in body) return refused('site', SITE_FIXED);
  const fields = [
    ...(kind === 'jira' ? [['email', emailField] as const] : []),
    ['team', scopeField(kind)],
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
