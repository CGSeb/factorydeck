import { Hono } from 'hono';
import type { RoleList, RoleListResponse, RoleQuery } from '../roles/types.ts';
import type { ApiContext } from './api-context.ts';
import { periodRoute } from './route-helpers.ts';

export interface RoleSource {
  list: (query: RoleQuery) => Promise<RoleList>;
}

export function roleRoutes(roles: RoleSource, context: ApiContext): Hono {
  const routes = new Hono();
  routes.get(
    '/',
    periodRoute<RoleListResponse>(context, async (query) => ({
      list: await roles.list(query),
    })),
  );
  return routes;
}
