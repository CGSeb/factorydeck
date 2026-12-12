import { Hono } from 'hono';
import { describe, expect, it } from 'vitest';
import type { ProjectStore } from '../team/projects.ts';
import { adminRoutes } from './admin-routes.ts';
import { apiContext } from './api-context.ts';
import type { AuthEnv } from './auth-routes.ts';

const OFF = {
  autoBuild: false,
  autoFix: false,
  milestone: null,
  maxRunning: null,
  runnerLabels: [],
  priorityLabels: [],
  model: null,
  effort: null,
};

describe('PUT /api/admin/projects/:id/automation with the database down', () => {
  function downApp(): Hono<AuthEnv> {
    const unused = () => Promise.reject(new Error('Not used'));
    const projects: ProjectStore = {
      list: unused,
      remotesNotAdded: unused,
      defaultTokens: unused,
      githubApp: unused,
      add: unused,
      update: unused,
      remove: unused,
      automation: unused,
      saveAutomation: unused,
    };
    const routes = new Hono<AuthEnv>();
    routes.use('*', async (c, next) => {
      c.set('account', {
        id: 1,
        email: 'ada@example.test',
        name: 'Ada',
        role: 'manager',
      });
      await next();
    });
    routes.route(
      '/api/admin',
      adminRoutes(
        { projects },
        apiContext(() => Promise.resolve(false), 10),
      ),
    );
    return routes;
  }

  function sent(body: unknown): Promise<Response> {
    return Promise.resolve(
      downApp().request('/api/admin/projects/1/automation', {
        method: 'PUT',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(body),
      }),
    );
  }

  it('answers the 400 of a wrong body before the 503', async () => {
    const response = await sent({ ...OFF, maxRunning: 0 });

    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({
      error: 'Jobs at once must be a whole number from 1 to 32',
      field: 'maxRunning',
    });
  });

  it('answers 503 for a right body', async () => {
    const response = await sent(OFF);

    expect(response.status).toBe(503);
    expect(await response.json()).toEqual({
      status: 'unreachable',
      refreshSeconds: 10,
    });
  });
});
