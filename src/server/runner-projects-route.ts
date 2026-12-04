import { Hono } from 'hono';
import {
  checkFormat,
  checkNotEmpty,
  unknownProjectMessage,
} from '../runners/projects.ts';
import type { RunnerSource } from '../runners/list.ts';
import { RUNNER_NOT_FOUND } from '../runners/types.ts';
import { accountIdOf } from '../team/account-change.ts';
import { MANAGERS_ONLY } from '../team/types.ts';
import type { ApiContext } from './api-context.ts';
import type { AuthEnv } from './auth-routes.ts';
import { jsonObject } from './cli-body.ts';

export function runnerProjectsRoute(
  runners: RunnerSource,
  { fromDatabase }: ApiContext,
): Hono<AuthEnv> {
  const routes = new Hono<AuthEnv>();
  routes.put('/:id/projects', async (c) => {
    if (c.get('account').role !== 'manager') {
      return c.json({ error: MANAGERS_ONLY }, 403);
    }
    const id = accountIdOf(c.req.param('id'));
    if (id === undefined) return c.json({ error: RUNNER_NOT_FOUND }, 404);
    const checked = checkNotEmpty(
      checkFormat((await jsonObject(c))['projects'], true),
    );
    if (!checked.ok) {
      return c.json({ error: checked.error, field: checked.field }, 400);
    }
    const changed = await fromDatabase(() =>
      runners.setProjects(id, checked.projects),
    );
    switch (changed.status) {
      case 'unreachable':
        return c.json(changed, 503);
      case 'not-found':
        return c.json({ error: RUNNER_NOT_FOUND }, 404);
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
