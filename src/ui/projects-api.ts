import type { DefaultTokenHost } from '../team/default-git-host-token.ts';
import type { TokenSource } from '../team/effective-token.ts';
import type {
  DefaultTokensSet,
  ListedProject as StoredProject,
  NoRemote,
  PendingRemote,
  ProjectAutomation,
  ProjectMilestone,
  ProjectsResponse,
  TeamProject,
} from '../team/project-types.ts';
import {
  DATABASE_UNREACHABLE,
  OFFLINE,
  defaultFetch,
  errorOf,
  failed,
  fetchAdminView,
  isRecord,
  refusedOn403,
  send,
} from './api-client.ts';
import { isAutomation, isMilestone } from './automation-shape.ts';

export type {
  DefaultTokenHost,
  DefaultTokensSet,
  NoRemote,
  PendingRemote,
  ProjectAutomation,
  ProjectMilestone,
  TeamProject,
  TokenSource,
};

export type ListedProject = StoredProject & {
  tokenSource?: TokenSource | null;
};

export const PROJECTS_URL = '/api/admin/projects';

export type ProjectsView =
  | (Omit<Extract<ProjectsResponse, { status: 'ok' }>, 'projects'> & {
      projects: ListedProject[];
      defaultTokens?: DefaultTokensSet;
      githubApp?: boolean;
    })
  | Extract<ProjectsResponse, { status: 'unreachable' }>
  | { status: 'refused'; refreshSeconds: number };

export type LoadProjects = () => Promise<ProjectsView | undefined>;

export interface ProjectInput {
  remote: string;
  name: string;
}

export type ProjectField = 'remote' | 'name';

export type AddProjectOutcome =
  | { status: 'added'; project: TeamProject }
  | { status: 'invalid'; field: ProjectField; message: string }
  | { status: 'failed'; message: string };

export type AddProject = (input: ProjectInput) => Promise<AddProjectOutcome>;

export type SaveProjectOutcome =
  | { status: 'saved'; project: ListedProject }
  | { status: 'invalid'; field: ProjectField; message: string }
  | { status: 'missing' }
  | { status: 'failed'; message: string };

export type SaveProject = (
  id: number,
  changes: Partial<ProjectInput>,
) => Promise<SaveProjectOutcome>;
export type RemoveProjectOutcome = 'removed' | 'not-found' | 'failed';

export type RemoveProject = (
  project: TeamProject,
) => Promise<RemoveProjectOutcome>;

function isProject(value: unknown): value is TeamProject {
  return (
    isRecord(value) &&
    typeof value['id'] === 'number' &&
    typeof value['name'] === 'string' &&
    typeof value['slug'] === 'string' &&
    typeof value['remote'] === 'string' &&
    typeof value['createdAt'] === 'string'
  );
}

function isListed(value: unknown): value is ListedProject {
  return (
    isProject(value) &&
    isRecord(value) &&
    typeof value['sessions'] === 'number' &&
    typeof value['tokenSet'] === 'boolean' &&
    isAutomation(value['automation']) &&
    Array.isArray(value['milestones']) &&
    value['milestones'].every(isMilestone)
  );
}

function withSource(project: StoredProject): ListedProject {
  if (!isRecord(project) || !('tokenSource' in project)) return project;
  const tokenSource = project['tokenSource'];
  return {
    ...project,
    tokenSource:
      tokenSource === 'project' ||
      tokenSource === 'default' ||
      tokenSource === 'app'
        ? tokenSource
        : null,
  };
}

function defaultTokensOf(value: unknown): DefaultTokensSet | undefined {
  if (!isRecord(value)) return undefined;
  const github = value['github.com'];
  const gitlab = value['gitlab.com'];
  if (typeof github !== 'boolean' || typeof gitlab !== 'boolean') {
    return undefined;
  }
  return { 'github.com': github, 'gitlab.com': gitlab };
}

function isTime(value: unknown): value is string | null {
  return value === null || typeof value === 'string';
}

function isPendingRemote(value: unknown): value is PendingRemote {
  return (
    isRecord(value) &&
    typeof value['remote'] === 'string' &&
    typeof value['sessions'] === 'number' &&
    isTime(value['firstAt']) &&
    isTime(value['lastAt'])
  );
}

function isNoRemote(value: unknown): value is NoRemote | null {
  return (
    value === null ||
    (isRecord(value) &&
      typeof value['sessions'] === 'number' &&
      typeof value['folders'] === 'number')
  );
}

function okView(
  body: Record<string, unknown>,
  refreshSeconds: number,
): ProjectsView | undefined {
  const projects: unknown = body['projects'];
  const pendingRemotes: unknown = body['pendingRemotes'];
  const noRemote: unknown = body['noRemote'];
  if (
    body['status'] !== 'ok' ||
    !Array.isArray(projects) ||
    !projects.every(isListed) ||
    !Array.isArray(pendingRemotes) ||
    !pendingRemotes.every(isPendingRemote) ||
    !isNoRemote(noRemote)
  ) {
    return undefined;
  }
  const defaultTokens = defaultTokensOf(body['defaultTokens']);
  return {
    status: 'ok',
    refreshSeconds,
    secretKey: body['secretKey'] === true,
    projects: projects.map(withSource),
    pendingRemotes,
    noRemote,
    ...(defaultTokens === undefined ? {} : { defaultTokens }),
    ...(typeof body['githubApp'] === 'boolean'
      ? { githubApp: body['githubApp'] }
      : {}),
  };
}

function fieldOf(body: unknown): ProjectField | undefined {
  const field = isRecord(body) ? body['field'] : undefined;
  return field === 'remote' || field === 'name' ? field : undefined;
}

type Refusal =
  | { status: 'invalid'; field: ProjectField; message: string }
  | { status: 'failed'; message: string };

function refusalOf(status: number, body: unknown): Refusal {
  const message = errorOf(body);
  if (message !== undefined && status === 409) {
    return { status: 'invalid', field: 'remote', message };
  }
  const field = fieldOf(body);
  if (message !== undefined && status === 400 && field !== undefined) {
    return { status: 'invalid', field, message };
  }
  return failed(message);
}

export function projectsLoader(
  fetchImpl: typeof fetch = defaultFetch,
): LoadProjects {
  return () =>
    fetchAdminView(fetchImpl, PROJECTS_URL, okView, { early: refusedOn403 });
}

export function projectAdder(
  fetchImpl: typeof fetch = defaultFetch,
): AddProject {
  return async (input) => {
    const reply = await send(fetchImpl, PROJECTS_URL, {
      method: 'POST',
      json: input,
    });
    if (reply === OFFLINE) return failed();
    if (reply.status === 201 && isProject(reply.body)) {
      return { status: 'added', project: reply.body };
    }
    if (reply.status === 503) return failed(DATABASE_UNREACHABLE);
    return refusalOf(reply.status, reply.body);
  };
}

export function projectSaver(
  fetchImpl: typeof fetch = defaultFetch,
): SaveProject {
  return async (id, changes) => {
    const reply = await send(fetchImpl, `${PROJECTS_URL}/${String(id)}`, {
      method: 'PATCH',
      json: changes,
    });
    if (reply === OFFLINE) return failed();
    if (reply.status === 200 && isListed(reply.body)) {
      return { status: 'saved', project: reply.body };
    }
    if (reply.status === 404) return { status: 'missing' };
    if (reply.status === 503) return failed(DATABASE_UNREACHABLE);
    return refusalOf(reply.status, reply.body);
  };
}

export function projectRemover(
  fetchImpl: typeof fetch = defaultFetch,
): RemoveProject {
  return async (project) => {
    try {
      const response = await fetchImpl(
        `${PROJECTS_URL}/${String(project.id)}`,
        { method: 'DELETE' },
      );
      if (response.status === 204) return 'removed';
      return response.status === 404 ? 'not-found' : 'failed';
    } catch {
      return 'failed';
    }
  };
}
