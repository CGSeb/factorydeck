import { Hono } from 'hono';
import type {
  IssueCounts,
  JobCounts,
  SidebarResponse,
} from '../sidebar/types.ts';
import type { ApiContext } from './api-context.ts';

export interface SidebarSource {
  issues: (project: string | undefined) => Promise<IssueCounts>;
  jobs: (project: string | undefined) => Promise<JobCounts>;
}

export function sidebarRoutes(
  sidebar: SidebarSource,
  { fromDatabase }: ApiContext,
): Hono {
  const routes = new Hono();
  routes.get('/', async (c) => {
    const project = c.req.query('project') || undefined;
    const body: SidebarResponse = await fromDatabase(async () => {
      const [{ ready, yourMove }, jobs] = await Promise.all([
        sidebar.issues(project),
        sidebar.jobs(project),
      ]);
      return { ready, jobs, yourMove };
    });
    return c.json(body, 'ready' in body ? 200 : 503);
  });
  return routes;
}
