import { Hono } from 'hono';
import type { StoredRoleRule } from '../roles/default-roles.ts';
import type { StoredWorkItemRule } from '../roles/default-work-items.ts';
import {
  type RoleRuleStore,
  type RuleStore,
  type WorkItemRuleStore,
  rulesWithBuiltIn,
} from '../roles/project-rules.ts';
import { roleRuleFields, workItemRuleFields } from '../roles/rule-fields.ts';
import type { ApiContext } from './api-context.ts';
import type { AuthEnv } from './auth-routes.ts';
import { jsonObject } from './cli-body.ts';
import { pathId } from './path-id.ts';

export type RulesResponse<T> =
  | {
      status: 'ok';
      refreshSeconds: number;
      rules: T[];
      builtIn: T[];
      defaults?: T[];
    }
  | { status: 'unreachable'; refreshSeconds: number };

export type RoleRulesResponse = RulesResponse<StoredRoleRule>;
export type WorkItemRulesResponse = RulesResponse<StoredWorkItemRule>;

type RuleFields<T> =
  | { ok: true; rules: T[] }
  | { ok: false; error: string; field: string; rule?: number };

interface RuleKind<T> {
  kind: string;
  store: RuleStore<T>;
  fieldsOf: (body: Record<string, unknown>) => RuleFields<T>;
  extra: { defaults?: T[] };
}

const NOT_FOUND = { error: 'Not found' };

function ruleRoutes<T>(
  { kind, store, fieldsOf, extra }: RuleKind<T>,
  { refreshSeconds, fromDatabase }: ApiContext,
): Hono<AuthEnv> {
  const routes = new Hono<AuthEnv>();
  routes.get(`/:id/rules/${kind}`, async (c) => {
    const id = pathId(c.req.param('id'));
    if (id === undefined) return c.json(NOT_FOUND, 404);
    const found = await fromDatabase(() => rulesWithBuiltIn(store, id));
    if (found === undefined) return c.json(NOT_FOUND, 404);
    if ('status' in found) return c.json(found, 503);
    const body: RulesResponse<T> = {
      status: 'ok',
      refreshSeconds,
      ...found,
      ...extra,
    };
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

export function roleRuleRoutes(
  store: RoleRuleStore,
  context: ApiContext,
): Hono<AuthEnv> {
  return ruleRoutes(
    { kind: 'role', store, fieldsOf: roleRuleFields, extra: {} },
    context,
  );
}

export function workItemRuleRoutes(
  store: WorkItemRuleStore,
  context: ApiContext,
): Hono<AuthEnv> {
  return ruleRoutes(
    {
      kind: 'work_item',
      store,
      fieldsOf: workItemRuleFields,
      extra: { defaults: [] },
    },
    context,
  );
}
