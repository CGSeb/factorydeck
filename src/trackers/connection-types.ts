export const TRACKER_KINDS = ['linear', 'jira'] as const;

export type TrackerKind = (typeof TRACKER_KINDS)[number];

export function trackerKindOf(value: string): TrackerKind {
  const kind = TRACKER_KINDS.find((known) => known === value);
  if (kind === undefined) throw new Error(`Unknown tracker kind ${value}`);
  return kind;
}

export interface TrackerConnection {
  id: number;
  kind: TrackerKind;
  name: string;
  site: string;
  defaultScope: string;
  email: string | null;
  tokenSetAt: string;
  tokenSetBy: { id: number; name: string } | null;
  createdAt: string;
}

export type TrackerConnectionsResponse =
  | {
      status: 'ok';
      refreshSeconds: number;
      secretKey: boolean;
      connections: TrackerConnection[];
    }
  | { status: 'unreachable'; refreshSeconds: number };

export interface TrackerRefusal {
  error: string;
  message: string;
  field?: string;
}

export const NOT_FOUND: TrackerRefusal = {
  error: 'NOT_FOUND',
  message: 'Not found',
};

export const NO_SECRET_KEY: TrackerRefusal = {
  error: 'NO_SECRET_KEY',
  message: 'No secret key: set FACTORYDECK_SECRET_KEY',
};

export const KEY_UNREADABLE: TrackerRefusal = {
  error: 'KEY_UNREADABLE',
  message: 'The API key cannot be decrypted: set it again.',
  field: 'token',
};

export function nameTaken(name: string): TrackerRefusal {
  return {
    error: 'NAME_TAKEN',
    message: `Another connection is already named ${name}.`,
  };
}

export function otherWorkspace(urlKey: string, site: string): TrackerRefusal {
  return {
    error: 'OTHER_WORKSPACE',
    message: `This key belongs to Linear workspace ${urlKey}, not ${site}.`,
  };
}

export interface ProjectRef {
  slug: string;
  name: string;
}

const DEFAULT_SCOPE_NAMES: Record<TrackerKind, string> = {
  linear: 'default team',
  jira: 'default Jira project',
};

export function defaultTeamInUse(
  projects: readonly ProjectRef[],
  kind: TrackerKind = 'linear',
): TrackerRefusal & { projects: ProjectRef[] } {
  const sorted = [...projects].sort((left, right) =>
    left.name.localeCompare(right.name, 'en', { sensitivity: 'base' }),
  );
  return {
    error: 'DEFAULT_TEAM_IN_USE',
    message: `Projects use the connection's ${DEFAULT_SCOPE_NAMES[kind]}: ${sorted.map(({ name }) => name).join(', ')}.`,
    projects: sorted,
  };
}
