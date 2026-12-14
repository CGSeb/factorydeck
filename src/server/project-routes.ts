import { Hono } from 'hono';
import type { FactoryResponse, FactoryStatus } from '../projects/types.ts';
import type { ApiContext } from './api-context.ts';
import { okOr503 } from './route-helpers.ts';

export interface ProjectSource {
  factoryStatus: () => Promise<FactoryStatus>;
}

export function projectRoutes(
  projects: ProjectSource,
  { refreshSeconds, fromDatabase }: ApiContext,
): Hono {
  const routes = new Hono();
  routes.get('/factory', async (c) => {
    const body: FactoryResponse = await fromDatabase(async () => ({
      status: 'ok',
      refreshSeconds,
      ...(await projects.factoryStatus()),
    }));
    return okOr503(c, body);
  });
  return routes;
}
