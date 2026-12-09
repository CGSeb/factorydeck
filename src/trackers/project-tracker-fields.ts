import type { TrackerKind } from './connection-types.ts';
import {
  jiraProjectField,
  teamField,
  tokenField,
} from './connection-fields.ts';
import {
  CONNECTION_FIELD,
  JIRA_LABEL_SPACES,
  JIRA_PROJECT_FIELD,
  JIRA_TOKEN_FIELD,
  LABEL_FIELD,
  PROJECT_FIELD,
  TEAM_TYPE,
  TOKEN_TYPE,
} from './project-tracker-types.ts';

const MAX_PROJECT = 200;
const MAX_LABEL = 80;

export type TrackerField =
  'connection' | 'team' | 'project' | 'label' | 'token';

export interface TrackerFieldError {
  ok: false;
  field: TrackerField;
  message: string;
}

export interface TrackerChoice {
  connection: number;
  team: string | null;
  project: string | null;
  label: string | null;
  token: string | null | undefined;
}

export type TrackerFields =
  { ok: true; value: TrackerChoice | { connection: null } } | TrackerFieldError;

type Read<T> = { ok: true; value: T } | TrackerFieldError;

function refused(field: TrackerField, message: string): TrackerFieldError {
  return { ok: false, field, message };
}

function connectionOf(body: Record<string, unknown>): Read<number | null> {
  const value = body['connection'];
  if (value === null) return { ok: true, value: null };
  if (typeof value === 'number' && Number.isSafeInteger(value) && value > 0) {
    return { ok: true, value };
  }
  return refused('connection', CONNECTION_FIELD);
}

function textOf(
  field: 'project' | 'label',
  value: unknown,
  max: number,
  message: string,
): Read<string | null> {
  if (value === undefined || value === null) return { ok: true, value: null };
  if (typeof value !== 'string') return refused(field, message);
  const text = value.trim();
  const length = Array.from(text).length;
  if (length === 0 || length > max || text.includes('\0')) {
    return refused(field, message);
  }
  return { ok: true, value: text };
}

export function connectionIdOf(body: Record<string, unknown>): number | null {
  const connection = connectionOf(body);
  return connection.ok ? connection.value : null;
}

function teamOf(value: unknown, kind: TrackerKind): Read<string | null> {
  if (value === undefined || value === null) return { ok: true, value: null };
  if (typeof value !== 'string') return refused('team', TEAM_TYPE);
  const team = kind === 'jira' ? jiraProjectField(value) : teamField(value);
  return team.ok ? team : refused('team', team.message);
}

function projectOf(value: unknown, kind: TrackerKind): Read<string | null> {
  if (kind !== 'jira')
    return textOf('project', value, MAX_PROJECT, PROJECT_FIELD);
  return value === undefined || value === null
    ? { ok: true, value: null }
    : refused('project', JIRA_PROJECT_FIELD);
}

function labelOf(value: unknown, kind: TrackerKind): Read<string | null> {
  const label = textOf('label', value, MAX_LABEL, LABEL_FIELD);
  if (!label.ok || kind !== 'jira' || label.value === null) return label;
  return /\s/u.test(label.value) ? refused('label', JIRA_LABEL_SPACES) : label;
}

function tokenOf(
  value: unknown,
  kind: TrackerKind,
): Read<string | null | undefined> {
  if (value === undefined || value === null) return { ok: true, value };
  if (typeof value !== 'string') return refused('token', TOKEN_TYPE);
  if (kind === 'jira') return refused('token', JIRA_TOKEN_FIELD);
  const token = tokenField(value);
  return token.ok ? token : refused('token', token.message);
}

export function trackerFields(
  body: Record<string, unknown>,
  kind: TrackerKind = 'linear',
): TrackerFields {
  const connection = connectionOf(body);
  if (!connection.ok) return connection;
  const team = teamOf(body['team'], kind);
  if (!team.ok) return team;
  const project = projectOf(body['project'], kind);
  if (!project.ok) return project;
  const label = labelOf(body['label'], kind);
  if (!label.ok) return label;
  const token = tokenOf(body['token'], kind);
  if (!token.ok) return token;
  if (connection.value === null)
    return { ok: true, value: { connection: null } };
  return {
    ok: true,
    value: {
      connection: connection.value,
      team: team.value,
      project: project.value,
      label: label.value,
      token: token.value,
    },
  };
}
