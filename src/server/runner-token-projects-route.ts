import { Hono } from 'hono';
import {
  checkFormat,
  checkNotEmpty,
  unknownProjectMessage,
} from '../runners/projects.ts';
import {
  RUNNER_TOKEN_NOT_FOUND,
  type RunnerTokens,
} from '../runners/runner-tokens.ts';
import type { ApiContext } from './api-context.ts';
import type { AuthEnv } from './auth-routes.ts';
import { jsonObject } from './cli-body.ts';
import { pathId } from './path-id.ts';

export function runnerTokenProjectsRoute(
  tokens: RunnerTokens,
  { fromDatabase }: ApiContext,
): Hono<AuthEnv> {
  const routes = new Hono<AuthEnv>();
  routes.put('/:id/projects', async (c) => {
    const id = pathId(c.req.param('id'));
    if (id === undefined) {
      return c.json({ error: RUNNER_TOKEN_NOT_FOUND }, 404);
    }
    const checked = checkNotEmpty(
      checkFormat((await jsonObject(c))['projects'], false),
    );
    if (!checked.ok)
      return c.json({ error: checked.error, field: checked.field }, 400);
    const changed = await fromDatabase(() =>
      tokens.setProjects(id, checked.projects),
    );
    switch (changed.status) {
      case 'unreachable':
        return c.json(changed, 503);
      case 'not-found':
        return c.json({ error: RUNNER_TOKEN_NOT_FOUND }, 404);
      case 'unknown-project':
        return c.json(
          { error: unknownProjectMessage(changed.id), field: 'projects' },
          400,
        );
      case 'saved':
        return c.body(null, 204);
    }
  });
  return routes;
}
