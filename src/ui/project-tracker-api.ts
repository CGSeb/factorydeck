import type { LinearOptions } from '../trackers/linear-options.ts';
import type {
  FlowState,
  ProjectTracker,
  ProjectTrackerFactory,
} from '../trackers/project-tracker-types.ts';
import { DATABASE_UNREACHABLE, SERVER_UNREACHABLE } from './auth-api.ts';
import type { SaveProjectTracker } from './project-tracker-save.ts';
import type { LoadTrackers } from './trackers-api.ts';

export type { FlowState, LinearOptions, ProjectTracker, ProjectTrackerFactory };

export const JOBS_RUNNING_MESSAGE =
  "Wait for the project's queued and running jobs to end.";

export type TrackerLoad =
  | { status: 'ok'; tracker: ProjectTracker }
  | { status: 'missing' }
  | { status: 'failed'; message: string };

export type LoadProjectTracker = (id: number) => Promise<TrackerLoad>;

export type OptionsLoad =
  ({ status: 'ok' } & LinearOptions) | { status: 'failed'; message: string };

export type LoadTrackerOptions = (
  id: number,
  connection: number,
  team: string,
) => Promise<OptionsLoad>;

export type SwitchOutcome =
  | { status: 'saved'; tracker: ProjectTracker }
  | { status: 'missing' }
  | { status: 'failed'; message: string };

export type SwitchToGitHost = (id: number) => Promise<SwitchOutcome>;

export interface ProjectTrackerSources {
  loadProjectTracker: LoadProjectTracker;
  loadTrackerOptions: LoadTrackerOptions;
  switchToGitHost: SwitchToGitHost;
  loadTrackers?: LoadTrackers | undefined;
  saveProjectTracker?: SaveProjectTracker | undefined;
}

export function trackerUrl(id: number): string {
  return `/api/admin/projects/${String(id)}/tracker`;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isText(value: unknown): value is string | null {
  return value === null || typeof value === 'string';
}

const FLOW_KEYS: readonly FlowState[] = [
  'ready',
  'working',
  'needs_spec',
  'review',
  'blocked',
];

function isFactory(value: unknown): value is ProjectTrackerFactory | null {
  if (value === null) return true;
  if (!isRecord(value)) return false;
  const states = value['states'];
  return (
    ['kind', 'team', 'project', 'label', 'done'].every((key) =>
      isText(value[key]),
    ) &&
    isRecord(states) &&
    FLOW_KEYS.every((key) => isText(states[key]))
  );
}

function isConnection(value: unknown): boolean {
  return (
    value === null ||
    (isRecord(value) &&
      typeof value['id'] === 'number' &&
      typeof value['name'] === 'string' &&
      (value['kind'] === 'linear' || value['kind'] === 'jira') &&
      typeof value['site'] === 'string')
  );
}

function isOwnToken(value: unknown): boolean {
  if (value === null) return true;
  if (!isRecord(value) || typeof value['setAt'] !== 'string') return false;
  const by = value['setBy'];
  return (
    by === null ||
    (isRecord(by) &&
      typeof by['id'] === 'number' &&
      typeof by['name'] === 'string')
  );
}

function isProject(value: unknown): boolean {
  return (
    value === null ||
    (isRecord(value) &&
      typeof value['id'] === 'string' &&
      typeof value['name'] === 'string')
  );
}

function isKeyList(value: unknown): boolean {
  return Array.isArray(value) && value.every((key) => typeof key === 'string');
}

export function isProjectTracker(value: unknown): value is ProjectTracker {
  return (
    isRecord(value) &&
    value['status'] === 'ok' &&
    typeof value['refreshSeconds'] === 'number' &&
    isConnection(value['connection']) &&
    isText(value['team']) &&
    isText(value['effectiveTeam']) &&
    isProject(value['project']) &&
    isText(value['label']) &&
    isOwnToken(value['ownToken']) &&
    isFactory(value['factory']) &&
    isKeyList(value['unclosed'])
  );
}

async function bodyOf(response: Response): Promise<unknown> {
  return response.json().catch(() => undefined);
}

export function projectTrackerLoader(
  fetchImpl: typeof fetch = (...args) => fetch(...args),
): LoadProjectTracker {
  return async (id) => {
    let response: Response;
    try {
      response = await fetchImpl(trackerUrl(id));
    } catch {
      return { status: 'failed', message: SERVER_UNREACHABLE };
    }
    if (response.status === 404) return { status: 'missing' };
    if (response.status === 503) {
      return { status: 'failed', message: DATABASE_UNREACHABLE };
    }
    const body = await bodyOf(response);
    if (response.status === 200 && isProjectTracker(body)) {
      return { status: 'ok', tracker: body };
    }
    return { status: 'failed', message: SERVER_UNREACHABLE };
  };
}

function listOf(value: unknown, keys: readonly string[]): boolean {
  return (
    Array.isArray(value) &&
    value.every(
      (item) =>
        isRecord(item) && keys.every((key) => typeof item[key] === 'string'),
    )
  );
}

function isLinearOptions(value: unknown): value is LinearOptions {
  return (
    isRecord(value) &&
    listOf(value['teams'], ['key', 'name']) &&
    listOf(value['projects'], ['id', 'name']) &&
    listOf(value['labels'], ['name']) &&
    listOf(value['states'], ['name', 'type'])
  );
}

function optionsOf({
  teams,
  projects,
  labels,
  states,
}: LinearOptions): LinearOptions {
  return { teams, projects, labels, states };
}

export function answerMessage(status: number, body: unknown): string {
  if (!isRecord(body)) return SERVER_UNREACHABLE;
  if (status === 503 && body['status'] === 'unreachable') {
    return DATABASE_UNREACHABLE;
  }
  const message = body['message'];
  return typeof message === 'string' && message !== ''
    ? message
    : SERVER_UNREACHABLE;
}

export function trackerOptionsLoader(
  fetchImpl: typeof fetch = (...args) => fetch(...args),
): LoadTrackerOptions {
  return async (id, connection, team) => {
    const query = new URLSearchParams({ connection: String(connection), team });
    let response: Response;
    try {
      response = await fetchImpl(
        `${trackerUrl(id)}/options?${query.toString()}`,
      );
    } catch {
      return { status: 'failed', message: SERVER_UNREACHABLE };
    }
    const body = await bodyOf(response);
    if (response.status === 200 && isLinearOptions(body)) {
      return { status: 'ok', ...optionsOf(body) };
    }
    return { status: 'failed', message: answerMessage(response.status, body) };
  };
}

export function gitHostTrackerSetter(
  fetchImpl: typeof fetch = (...args) => fetch(...args),
): SwitchToGitHost {
  return async (id) => {
    let response: Response;
    try {
      response = await fetchImpl(trackerUrl(id), {
        method: 'PUT',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ connection: null }),
      });
    } catch {
      return { status: 'failed', message: SERVER_UNREACHABLE };
    }
    const body = await bodyOf(response);
    if (response.status === 200 && isProjectTracker(body)) {
      return { status: 'saved', tracker: body };
    }
    if (response.status === 404) return { status: 'missing' };
    if (response.status === 503) {
      return { status: 'failed', message: DATABASE_UNREACHABLE };
    }
    if (isRecord(body) && body['error'] === 'JOBS_RUNNING') {
      return { status: 'failed', message: JOBS_RUNNING_MESSAGE };
    }
    return { status: 'failed', message: SERVER_UNREACHABLE };
  };
}

export type MaybeTrackerSources = {
  [K in keyof ProjectTrackerSources]?: ProjectTrackerSources[K] | undefined;
};
