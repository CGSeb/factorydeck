import { type Context, Hono } from 'hono';
import type {
  RoleRuleStore,
  WorkItemRuleStore,
} from '../roles/project-rules.ts';
import {
  BUSY,
  type AdminProjectsResponse,
  remoteTaken,
} from '../team/project-types.ts';
import { automationFields } from '../team/project-automation.ts';
import {
  type ProjectStore,
  projectChanges,
  projectFields,
} from '../team/projects.ts';
import { isRecord } from '../team/token-check.ts';
import { MANAGERS_ONLY } from '../team/types.ts';
import type { GithubAppSource } from './admin-github-app-routes.ts';
import { roleRuleRoutes, workItemRuleRoutes } from './admin-rule-routes.ts';
import { projectTrackerRoutes } from './admin-project-tracker-routes.ts';
import {
  type GitHostTokenSource,
  mountTokenRoutes,
} from './admin-token-routes.ts';
import { type TrackerSource, trackerRoutes } from './admin-tracker-routes.ts';
import type { ApiContext } from './api-context.ts';
import type { AuthEnv } from './auth-routes.ts';
import { pathId } from './path-id.ts';
import { type WebhookSource, webhookRoutes } from './admin-webhook-routes.ts';

export type { GitHostTokenSource };

export interface AdminSource {
  projects?: ProjectStore | undefined;
  roleRules?: RoleRuleStore | undefined;
  workItemRules?: WorkItemRuleStore | undefined;
  gitHostTokens?: GitHostTokenSource | undefined;
  trackers?: TrackerSource | undefined;
  githubApp?: GithubAppSource | undefined;
  webhooks?: WebhookSource | undefined;
}

const NOT_FOUND = { error: 'Not found' };

async function jsonObject(c: Context): Promise<Record<string, unknown>> {
  const body: unknown = await c.req.json().catch(() => undefined);
  return isRecord(body) ? body : {};
}

function projectRoutes(
  store: ProjectStore,
  { refreshSeconds, fromDatabase }: ApiContext,
  secretKey: boolean,
): Hono<AuthEnv> {
  const routes = new Hono<AuthEnv>();
  routes.get('/', async (c) => {
    const body: AdminProjectsResponse = await fromDatabase(async () => ({
      status: 'ok',
      refreshSeconds,
      secretKey,
      projects: await store.list(),
      defaultTokens: await store.defaultTokens(),
      githubApp: await store.githubApp(),
      ...(await store.remotesNotAdded()),
    }));
    return c.json(body, body.status === 'ok' ? 200 : 503);
  });
  routes.post('/', async (c) => {
    const fields = projectFields(await jsonObject(c));
    if (!fields.ok) {
      return c.json({ error: fields.error, field: fields.field }, 400);
    }
    const by = c.get('account').id;
    const result = await fromDatabase(() => store.add(fields.value, by));
    if (result.status === 'unreachable') return c.json(result, 503);
    if (result.status === 'exists') {
      return c.json({ error: remoteTaken(result.name) }, 409);
    }
    return c.json(result.project, 201);
  });
  routes.patch('/:id', async (c) => {
    const id = pathId(c.req.param('id'));
    if (id === undefined) return c.json(NOT_FOUND, 404);
    const fields = projectChanges(await jsonObject(c));
    const result = await fromDatabase(() =>
      store.update(id, fields.ok ? fields.value : {}),
    );
    if (result.status === 'unreachable') return c.json(result, 503);
    if (result.status === 'missing') return c.json(NOT_FOUND, 404);
    if (!fields.ok) {
      return c.json({ error: fields.error, field: fields.field }, 400);
    }
    if (result.status === 'exists') {
      return c.json({ error: remoteTaken(result.name) }, 409);
    }
    return c.json(result.project, 200);
  });
  routes.delete('/:id', async (c) => {
    const id = pathId(c.req.param('id'));
    if (id === undefined) return c.json(NOT_FOUND, 404);
    const result = await fromDatabase(() => store.remove(id));
    if (result === 'removed') return c.body(null, 204);
    if (result === 'not-found') return c.json(NOT_FOUND, 404);
    if (result === 'busy') return c.json({ error: BUSY }, 503);
    return c.json(result, 503);
  });
  return routes;
}

function automationRoutes(
  store: ProjectStore,
  { fromDatabase }: ApiContext,
): Hono<AuthEnv> {
  const routes = new Hono<AuthEnv>();
  routes.put('/:id/automation', async (c) => {
    const id = pathId(c.req.param('id'));
    if (id === undefined) return c.json(NOT_FOUND, 404);
    const fields = automationFields(await jsonObject(c));
    const result = await fromDatabase(() =>
      fields.ok ? store.saveAutomation(id, fields.value) : store.automation(id),
    );
    if (result === undefined) return c.json(NOT_FOUND, 404);
    if (!fields.ok) {
      return c.json({ error: fields.error, field: fields.field }, 400);
    }
    if ('status' in result) return c.json(result, 503);
    return c.json(result, 200);
  });
  return routes;
}

export function adminRoutes(
  admin: AdminSource | undefined,
  context: ApiContext,
): Hono<AuthEnv> {
  const routes = new Hono<AuthEnv>();
  routes.use('*', async (c, next) => {
    if (c.get('account').role !== 'manager') {
      return c.json({ error: MANAGERS_ONLY }, 403);
    }
    return next();
  });
  if (admin?.roleRules !== undefined) {
    routes.route('/projects', roleRuleRoutes(admin.roleRules, context));
  }
  if (admin?.workItemRules !== undefined) {
    routes.route('/projects', workItemRuleRoutes(admin.workItemRules, context));
  }
  mountTokenRoutes(routes, admin, context);
  if (admin?.trackers !== undefined) {
    routes.route('/trackers', trackerRoutes(admin.trackers, context));
    routes.route('/projects', projectTrackerRoutes(admin.trackers, context));
  }
  if (admin?.webhooks !== undefined) {
    routes.route('/projects', webhookRoutes(admin.webhooks, context));
  }
  if (admin?.projects !== undefined) {
    const secretKey = admin.gitHostTokens?.secretKey.status === 'ok';
    routes.route('/projects', automationRoutes(admin.projects, context));
    routes.route(
      '/projects',
      projectRoutes(admin.projects, context, secretKey),
    );
  }
  routes.all('*', (c) => c.json({ error: 'Not found' }, 404));
  return routes;
}
