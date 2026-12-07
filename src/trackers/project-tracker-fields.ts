import { teamField, tokenField } from './connection-fields.ts';
import {
  CONNECTION_FIELD,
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

function teamOf(value: unknown): Read<string | null> {
  if (value === undefined || value === null) return { ok: true, value: null };
  if (typeof value !== 'string') return refused('team', TEAM_TYPE);
  const team = teamField(value);
  return team.ok ? team : refused('team', team.message);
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

function tokenOf(value: unknown): Read<string | null | undefined> {
  if (value === undefined || value === null) return { ok: true, value };
  if (typeof value !== 'string') return refused('token', TOKEN_TYPE);
  const token = tokenField(value);
  return token.ok ? token : refused('token', token.message);
}

export function trackerFields(body: Record<string, unknown>): TrackerFields {
  const connection = connectionOf(body);
  if (!connection.ok) return connection;
  const team = teamOf(body['team']);
  if (!team.ok) return team;
  const project = textOf(
    'project',
    body['project'],
    MAX_PROJECT,
    PROJECT_FIELD,
  );
  if (!project.ok) return project;
  const label = textOf('label', body['label'], MAX_LABEL, LABEL_FIELD);
  if (!label.ok) return label;
  const token = tokenOf(body['token']);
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
