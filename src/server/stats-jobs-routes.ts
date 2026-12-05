import { Hono } from 'hono';
import type { JobStatsResponse } from '../stats/types.ts';
import type { ApiContext } from './api-context.ts';
import { INVALID_QUERY, skillQuery } from './skill-routes.ts';
import type { StatsSource } from './stats-routes.ts';

export function statsJobsRoutes(
  stats: Pick<StatsSource, 'jobs'>,
  { refreshSeconds, fromDatabase }: ApiContext,
): Hono {
  const routes = new Hono();
  routes.get('/jobs', async (c) => {
    const query = skillQuery((name) => c.req.query(name));
    if (query === undefined) return c.json(INVALID_QUERY, 400);
    const body: JobStatsResponse = await fromDatabase(async () => {
      const jobs = await stats.jobs(query);
      return { status: 'ok', refreshSeconds, jobs };
    });
    return c.json(body, body.status === 'ok' ? 200 : 503);
  });
  return routes;
}
