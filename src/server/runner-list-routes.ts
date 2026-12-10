import { Hono } from 'hono';
import { accountIdOf } from '../team/account-change.ts';
import { MANAGERS_ONLY } from '../team/types.ts';
import type { RunnerSource } from '../runners/list.ts';
import { updateAvailable } from '../runners/semver.ts';
import {
  RUNNER_NOT_FOUND,
  type RunnerListResponse,
  busyMessage,
  onlineMessage,
} from '../runners/types.ts';
import type { ApiContext } from './api-context.ts';
import type { AuthEnv } from './auth-routes.ts';
import { runnerProjectsRoute } from './runner-projects-route.ts';

export function runnerListRoutes(
  runners: RunnerSource,
  context: ApiContext,
  cliLatestVersion: () => string | null = () => null,
): Hono<AuthEnv> {
  const { refreshSeconds, fromDatabase } = context;
  const routes = new Hono<AuthEnv>();
  routes.get('/', async (c) => {
    const body: RunnerListResponse = await fromDatabase(async () => {
      const listed = await runners.list();
      const latest = cliLatestVersion();
      return {
        status: 'ok' as const,
        refreshSeconds,
        cliLatestVersion: latest,
        runners: listed.map((runner) => ({
          ...runner,
          updateAvailable: updateAvailable(runner.version, latest),
        })),
      };
    });
    return c.json(body, body.status === 'ok' ? 200 : 503);
  });
  routes.route('/', runnerProjectsRoute(runners, context));
  routes.delete('/:id', async (c) => {
    if (c.get('account').role !== 'manager') {
      return c.json({ error: MANAGERS_ONLY }, 403);
    }
    const id = accountIdOf(c.req.param('id'));
    if (id === undefined) return c.json({ error: RUNNER_NOT_FOUND }, 404);
    const outcome = await fromDatabase(() => runners.remove(id));
    switch (outcome.status) {
      case 'unreachable':
        return c.json(outcome, 503);
      case 'removed':
        return c.body(null, 204);
      case 'not-found':
        return c.json({ error: RUNNER_NOT_FOUND }, 404);
      case 'online':
        return c.json({ error: onlineMessage(outcome.name) }, 409);
      case 'busy':
        return c.json({ error: busyMessage(outcome.name) }, 409);
    }
  });
  return routes;
}
