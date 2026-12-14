import { type Context, Hono } from 'hono';
import {
  type CheckedProjects,
  type Projects,
  checkFormat,
  checkNotEmpty,
  unknownProjectMessage,
} from '../runners/projects.ts';
import type { RunnerSource } from '../runners/list.ts';
import {
  RUNNER_TOKEN_NOT_FOUND,
  type RunnerTokens,
} from '../runners/runner-tokens.ts';
import { RUNNER_NOT_FOUND } from '../runners/types.ts';
import { accountIdOf } from '../team/account-change.ts';
import type { ApiContext } from './api-context.ts';
import { managersOnly } from './auth-guard.ts';
import type { AuthEnv } from './auth-routes.ts';
import { pathId } from './path-id.ts';
import { jsonObject } from './route-helpers.ts';

type ProjectsChange =
  | { status: 'saved' }
  | { status: 'not-found' }
  | { status: 'unknown-project'; id: number };

interface ProjectsRoute<P extends Projects | null> {
  idOf: (raw: string) => number | undefined;
  notFound: string;
  check: (value: unknown) => CheckedProjects<P>;
  setProjects: (id: number, projects: P) => Promise<ProjectsChange>;
}

function projectsHandler<P extends Projects | null>(
  { idOf, notFound, check, setProjects }: ProjectsRoute<P>,
  { fromDatabase }: ApiContext,
): (c: Context<AuthEnv, '/:id/projects'>) => Promise<Response> {
  return async (c) => {
    const id = idOf(c.req.param('id'));
    if (id === undefined) return c.json({ error: notFound }, 404);
    const checked = checkNotEmpty(check((await jsonObject(c))['projects']));
    if (!checked.ok) {
      return c.json({ error: checked.error, field: checked.field }, 400);
    }
    const changed = await fromDatabase(() => setProjects(id, checked.projects));
    switch (changed.status) {
      case 'unreachable':
        return c.json(changed, 503);
      case 'not-found':
        return c.json({ error: notFound }, 404);
      case 'unknown-project':
        return c.json(
          { error: unknownProjectMessage(changed.id), field: 'projects' },
          400,
        );
      case 'saved':
        return c.body(null, 204);
    }
  };
}

export function runnerProjectsRoute(
  runners: RunnerSource,
  context: ApiContext,
): Hono<AuthEnv> {
  const routes = new Hono<AuthEnv>();
  routes.put(
    '/:id/projects',
    managersOnly,
    projectsHandler(
      {
        idOf: accountIdOf,
        notFound: RUNNER_NOT_FOUND,
        check: (value) => checkFormat(value, true),
        setProjects: runners.setProjects,
      },
      context,
    ),
  );
  return routes;
}

export function runnerTokenProjectsRoute(
  tokens: RunnerTokens,
  context: ApiContext,
): Hono<AuthEnv> {
  const routes = new Hono<AuthEnv>();
  routes.put(
    '/:id/projects',
    projectsHandler(
      {
        idOf: pathId,
        notFound: RUNNER_TOKEN_NOT_FOUND,
        check: (value) => checkFormat(value, false),
        setProjects: tokens.setProjects,
      },
      context,
    ),
  );
  return routes;
}
