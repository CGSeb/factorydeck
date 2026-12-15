import type { ProjectList } from '../runners/projects.ts';
import {
  DATABASE_UNREACHABLE,
  OFFLINE,
  type Reply,
  SERVER_UNREACHABLE,
  defaultFetch,
  errorOf,
  failed,
  isRecord,
  send,
} from './api-client.ts';
import { PROJECTS_URL } from './projects-api.ts';

export interface ProjectOption {
  id: number;
  name: string;
  remote: string;
}

export type ProjectsLoad =
  { status: 'ok'; projects: ProjectOption[] } | { status: 'failed' };

export type LoadTeamProjects = () => Promise<ProjectsLoad>;

export type ChosenProjects = 'same' | 'all' | number[];

export type SaveProjectsOutcome =
  | { status: 'saved' }
  | { status: 'invalid'; message: string }
  | { status: 'failed'; message: string; gone?: true };

export type SaveProjects = (
  id: number,
  projects: 'all' | number[] | null,
) => Promise<SaveProjectsOutcome>;

export const RUNNER_TOKENS_PROJECTS_URL = '/api/runner-tokens';
export const RUNNERS_PROJECTS_URL = '/api/runners';

function isProjectOption(value: unknown): value is ProjectOption {
  return (
    isRecord(value) &&
    typeof value['id'] === 'number' &&
    typeof value['name'] === 'string' &&
    typeof value['remote'] === 'string'
  );
}

export function isProjectList(value: unknown): value is ProjectList {
  return (
    value === 'all' ||
    (Array.isArray(value) &&
      value.every(
        (item) =>
          isRecord(item) &&
          typeof item['id'] === 'number' &&
          typeof item['name'] === 'string',
      ))
  );
}

function byName(left: ProjectOption, right: ProjectOption): number {
  const leftName = left.name.toLowerCase();
  const rightName = right.name.toLowerCase();
  if (leftName !== rightName) return leftName < rightName ? -1 : 1;
  return left.id - right.id;
}

export function teamProjectsLoader(
  fetchImpl: typeof fetch = defaultFetch,
): LoadTeamProjects {
  return async () => {
    try {
      const response = await fetchImpl(PROJECTS_URL);
      if (response.status !== 200) return { status: 'failed' };
      const body: unknown = await response.json();
      if (!isRecord(body) || body['status'] !== 'ok') {
        return { status: 'failed' };
      }
      const projects: unknown = body['projects'];
      if (!Array.isArray(projects) || !projects.every(isProjectOption)) {
        return { status: 'failed' };
      }
      return {
        status: 'ok',
        projects: projects
          .map(({ id, name, remote }) => ({ id, name, remote }))
          .sort(byName),
      };
    } catch {
      return { status: 'failed' };
    }
  };
}

function outcomeOf({ status, body }: Reply): SaveProjectsOutcome {
  if (status === 204) return { status: 'saved' };
  if (status === 503) return failed(DATABASE_UNREACHABLE);
  const message = errorOf(body) ?? SERVER_UNREACHABLE;
  if (status === 400) return { status: 'invalid', message };
  if (status === 404) return { status: 'failed', message, gone: true };
  return failed(message);
}

function projectsSaver(base: string, fetchImpl: typeof fetch): SaveProjects {
  return async (id, projects) => {
    const reply = await send(fetchImpl, `${base}/${String(id)}/projects`, {
      method: 'PUT',
      json: { projects },
    });
    return reply === OFFLINE ? failed() : outcomeOf(reply);
  };
}

export function runnerTokenProjectsSaver(
  fetchImpl: typeof fetch = defaultFetch,
): SaveProjects {
  return projectsSaver(RUNNER_TOKENS_PROJECTS_URL, fetchImpl);
}

export function runnerProjectsSaver(
  fetchImpl: typeof fetch = defaultFetch,
): SaveProjects {
  return projectsSaver(RUNNERS_PROJECTS_URL, fetchImpl);
}
