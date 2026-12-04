import { Hono } from 'hono';
import {
  RUNNER_TOKEN_NAME_ERROR,
  RUNNER_TOKEN_NOT_FOUND,
  type RunnerTokens,
  type RunnerTokensResponse,
  runnerTokenName,
  takenMessage,
} from '../runners/runner-tokens.ts';
import { MANAGERS_ONLY } from '../team/types.ts';
import type { ApiContext } from './api-context.ts';
import type { AuthEnv } from './auth-routes.ts';
import { jsonObject } from './cli-body.ts';
import { pathId } from './path-id.ts';

export function runnerTokenRoutes(
  tokens: RunnerTokens,
  { fromDatabase }: ApiContext,
): Hono<AuthEnv> {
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
    const name = runnerTokenName((await jsonObject(c))['name']);
    if (name === undefined) {
      return c.json({ error: RUNNER_TOKEN_NAME_ERROR, field: 'name' }, 400);
    }
    const accountId = c.get('account').id;
    const created = await fromDatabase(() => tokens.create(accountId, name));
    switch (created.status) {
      case 'unreachable':
        return c.json(created, 503);
      case 'taken':
        return c.json(
          { error: takenMessage(created.name), field: 'name' },
          409,
        );
      case 'created':
        return c.json(
          { id: created.id, name: created.name, token: created.token },
          201,
        );
    }
  });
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
