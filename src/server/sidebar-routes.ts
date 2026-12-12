import { Hono } from 'hono';
import type {
  JobCounts,
  ReadyCounts,
  SidebarResponse,
} from '../sidebar/types.ts';
import type { ApiContext } from './api-context.ts';

export interface SidebarSource {
  ready: (project: string | undefined) => Promise<ReadyCounts>;
  jobs: (project: string | undefined) => Promise<JobCounts>;
  yourMove: (project: string | undefined) => Promise<number>;
}

export function sidebarRoutes(
  sidebar: SidebarSource,
  { fromDatabase }: ApiContext,
): Hono {
  const routes = new Hono();
  routes.get('/', async (c) => {
    const project = c.req.query('project') || undefined;
    const body: SidebarResponse = await fromDatabase(async () => {
      const [ready, jobs, yourMove] = await Promise.all([
        sidebar.ready(project),
        sidebar.jobs(project),
        sidebar.yourMove(project),
      ]);
      return { ready, jobs, yourMove };
    });
    return c.json(body, 'ready' in body ? 200 : 503);
  });
  return routes;
}
