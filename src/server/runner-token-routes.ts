import { type Context, Hono } from 'hono';
import {
  checkFormat,
  checkNotEmpty,
  unknownProjectMessage,
} from '../runners/projects.ts';
import { runnerTokenProjectsRoute } from './runner-token-projects-route.ts';
import {
  RUNNER_TOKEN_NAME_ERROR,
  RUNNER_TOKEN_NOT_FOUND,
  type CreatedToken,
  type RunnerTokens,
  type RunnerTokensResponse,
  runnerTokenName,
  takenMessage,
} from '../runners/runner-tokens.ts';
import { MANAGERS_ONLY } from '../team/types.ts';
import type { ApiContext, Unreachable } from './api-context.ts';
import type { AuthEnv } from './auth-routes.ts';
import { jsonObject } from './cli-body.ts';
import { pathId } from './path-id.ts';

function answerCreated(
  c: Context,
  created: Unreachable | CreatedToken,
): Response {
  switch (created.status) {
    case 'unreachable':
      return c.json(created, 503);
    case 'unknown-project':
      return c.json(
        { error: unknownProjectMessage(created.id), field: 'projects' },
        400,
      );
    case 'taken':
      return c.json({ error: takenMessage(created.name), field: 'name' }, 409);
    case 'created':
      return c.json(
        { id: created.id, name: created.name, token: created.token },
        201,
      );
  }
}

export function runnerTokenRoutes(
  tokens: RunnerTokens,
  context: ApiContext,
): Hono<AuthEnv> {
  const { fromDatabase } = context;
  const routes = new Hono<AuthEnv>();
  routes.use('*', async (c, next) => {
    if (c.get('account').role !== 'manager') {
      return c.json({ error: MANAGERS_ONLY }, 403);
    }
    return next();
  });
  routes.get('/', async (c) => {
    const body: RunnerTokensResponse = await fromDatabase(async () => ({
      status: 'ok',
      tokens: await tokens.list(),
    }));
    return c.json(body, body.status === 'ok' ? 200 : 503);
  });
  routes.post('/', async (c) => {
    const body = await jsonObject(c);
    const name = runnerTokenName(body['name']);
    if (name === undefined) {
      return c.json({ error: RUNNER_TOKEN_NAME_ERROR, field: 'name' }, 400);
    }
    const checked = checkNotEmpty(
      checkFormat('projects' in body ? body['projects'] : 'all', false),
    );
    if (!checked.ok)
      return c.json({ error: checked.error, field: checked.field }, 400);
    const accountId = c.get('account').id;
    const created = await fromDatabase(() =>
      tokens.create({ accountId, name, projects: checked.projects }),
    );
    return answerCreated(c, created);
  });
  routes.route('/', runnerTokenProjectsRoute(tokens, context));
  routes.delete('/:id', async (c) => {
    const id = pathId(c.req.param('id'));
    if (id === undefined) {
      return c.json({ error: RUNNER_TOKEN_NOT_FOUND }, 404);
    }
    const removed = await fromDatabase(() => tokens.remove(id));
    if (typeof removed === 'object') return c.json(removed, 503);
    if (!removed) return c.json({ error: RUNNER_TOKEN_NOT_FOUND }, 404);
    return c.body(null, 204);
  });
  return routes;
}
