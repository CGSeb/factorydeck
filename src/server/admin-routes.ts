import { type Context, Hono } from 'hono';
import type { StoredRoleRule } from '../roles/default-roles.ts';
import type { StoredWorkItemRule } from '../roles/default-work-items.ts';
import {
  type RoleRuleStore,
  type RuleStore,
  type WorkItemRuleStore,
  rulesWithDefaults,
} from '../roles/project-rules.ts';
import { roleRuleFields, workItemRuleFields } from '../roles/rule-fields.ts';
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
import {
  type GitHostTokenStore,
  type SaveTokenResult,
  NO_SECRET_KEY,
  REMOTE_CHANGED,
  hostOf,
  repositoryPathOf,
  tokenFields,
} from '../team/git-host-token.ts';
import type { DefaultTokenStore } from '../team/default-git-host-token.ts';
import type { RunHostCli } from '../team/host-cli.ts';
import { checkToken, isRecord } from '../team/token-check.ts';
import { type SecretKey, encryptToken } from '../team/token-cipher.ts';
import { MANAGERS_ONLY } from '../team/types.ts';
import { defaultTokenRoutes } from './admin-default-token-routes.ts';
import { projectTrackerRoutes } from './admin-project-tracker-routes.ts';
import { type TrackerSource, trackerRoutes } from './admin-tracker-routes.ts';
import type { ApiContext, Unreachable } from './api-context.ts';
import type { AuthEnv } from './auth-routes.ts';
import { pathId } from './path-id.ts';

export interface GitHostTokenSource {
  secretKey: SecretKey;
  store: GitHostTokenStore;
  run: RunHostCli;
  defaults?: DefaultTokenStore | undefined;
}

export interface AdminSource {
  projects?: ProjectStore | undefined;
  roleRules?: RoleRuleStore | undefined;
  workItemRules?: WorkItemRuleStore | undefined;
  gitHostTokens?: GitHostTokenSource | undefined;
  trackers?: TrackerSource | undefined;
}

export type RulesResponse<T> =
  | { status: 'ok'; refreshSeconds: number; rules: T[]; defaults?: T[] }
  | { status: 'unreachable'; refreshSeconds: number };

export type RoleRulesResponse = RulesResponse<StoredRoleRule>;
export type WorkItemRulesResponse = RulesResponse<StoredWorkItemRule>;

type RuleFields<T> =
  | { ok: true; rules: T[] }
  | { ok: false; error: string; field: string; rule?: number };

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

function ruleRoutes<T>(
  kind: string,
  store: RuleStore<T>,
  fieldsOf: (body: Record<string, unknown>) => RuleFields<T>,
  { refreshSeconds, fromDatabase }: ApiContext,
): Hono<AuthEnv> {
  const routes = new Hono<AuthEnv>();
  routes.get(`/:id/rules/${kind}`, async (c) => {
    const id = pathId(c.req.param('id'));
    if (id === undefined) return c.json(NOT_FOUND, 404);
    const found = await fromDatabase(() => rulesWithDefaults(store, id));
    if (found === undefined) return c.json(NOT_FOUND, 404);
    if ('status' in found) return c.json(found, 503);
    const body: RulesResponse<T> = { status: 'ok', refreshSeconds, ...found };
    return c.json(body, 200);
  });
  routes.put(`/:id/rules/${kind}`, async (c) => {
    const id = pathId(c.req.param('id'));
    if (id === undefined) return c.json(NOT_FOUND, 404);
    const fields = fieldsOf(await jsonObject(c));
    const rules = await fromDatabase(() =>
      fields.ok ? store.replace(id, fields.rules) : store.rules(id),
    );
    if (rules === undefined) return c.json(NOT_FOUND, 404);
    if ('status' in rules) return c.json(rules, 503);
    if (!fields.ok) {
      const { error, rule, field } = fields;
      return c.json(
        { error, ...(rule === undefined ? {} : { rule }), field },
        400,
      );
    }
    return c.json({ rules }, 200);
  });
  return routes;
}

function savedAnswer(
  c: Context<AuthEnv>,
  result: SaveTokenResult | Unreachable,
  defaultBranch: string,
): Response {
  if (result.status === 'unreachable') return c.json(result, 503);
  if (result.status === 'missing') return c.json(NOT_FOUND, 404);
  if (result.status === 'remote-changed') {
    return c.json({ error: REMOTE_CHANGED }, 409);
  }
  return c.json({ ...result.token, defaultBranch }, 200);
}

function gitHostTokenRoutes(
  { secretKey, store, run }: GitHostTokenSource,
  { fromDatabase }: ApiContext,
): Hono<AuthEnv> {
  const routes = new Hono<AuthEnv>();
  routes.put('/:id/git-host', async (c) => {
    const id = pathId(c.req.param('id'));
    if (id === undefined) return c.json(NOT_FOUND, 404);
    const target = await fromDatabase(() => store.project(id));
    if (target === undefined) return c.json(NOT_FOUND, 404);
    if ('status' in target) return c.json(target, 503);
    const fields = tokenFields(await jsonObject(c), target.remote);
    if (!fields.ok) {
      return c.json({ error: fields.error, field: fields.field }, 400);
    }
    if (secretKey.status !== 'ok') return c.json({ error: NO_SECRET_KEY }, 503);
    const check = await checkToken(
      run,
      {
        gitHost: fields.gitHost,
        host: hostOf(target.remote),
        path: repositoryPathOf(target.remote),
      },
      fields.token,
    );
    if (check.status === 'cli-missing') {
      return c.json({ error: check.error }, 503);
    }
    if (check.status === 'refused') {
      return c.json({ error: check.error, field: 'token' }, 422);
    }
    const ciphertext = encryptToken(secretKey.key, id, fields.token);
    const result = await fromDatabase(() =>
      store.save(id, {
        remote: target.remote,
        storedGitHost: fields.storedGitHost,
        ciphertext,
        by: c.get('account').id,
      }),
    );
    return savedAnswer(c, result, check.defaultBranch);
  });
  routes.delete('/:id/git-host/token', async (c) => {
    const id = pathId(c.req.param('id'));
    if (id === undefined) return c.json(NOT_FOUND, 404);
    const forgotten = await fromDatabase(() => store.forget(id));
    if (forgotten === false) return c.json(NOT_FOUND, 404);
    if (forgotten !== true) return c.json(forgotten, 503);
    return c.body(null, 204);
  });
  return routes;
}

function mountGitHostTokens(
  routes: Hono<AuthEnv>,
  source: GitHostTokenSource,
  context: ApiContext,
): void {
  routes.route('/projects', gitHostTokenRoutes(source, context));
  const { secretKey, run, defaults } = source;
  if (defaults === undefined) return;
  routes.route(
    '/git-host-tokens',
    defaultTokenRoutes({ secretKey, run, store: defaults }, context),
  );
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
    routes.route(
      '/projects',
      ruleRoutes('role', admin.roleRules, roleRuleFields, context),
    );
  }
  if (admin?.workItemRules !== undefined) {
    routes.route(
      '/projects',
      ruleRoutes('work_item', admin.workItemRules, workItemRuleFields, context),
    );
  }
  if (admin?.gitHostTokens !== undefined) {
    mountGitHostTokens(routes, admin.gitHostTokens, context);
  }
  if (admin?.trackers !== undefined) {
    routes.route('/trackers', trackerRoutes(admin.trackers, context));
    routes.route('/projects', projectTrackerRoutes(admin.trackers, context));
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
