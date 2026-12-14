import { Hono } from 'hono';
import type {
  SkillDetail,
  SkillList,
  SkillListResponse,
  SkillQuery,
  SkillResponse,
} from '../skills/types.ts';
import type { ApiContext } from './api-context.ts';
import {
  INVALID_QUERY,
  answerLoaded,
  periodRoute,
  skillQuery,
} from './route-helpers.ts';

export interface SkillSource {
  list: (query: SkillQuery) => Promise<SkillList>;
  detail: (skill: string, query: SkillQuery) => Promise<SkillDetail>;
}

export function skillRoutes(skills: SkillSource, context: ApiContext): Hono {
  const routes = new Hono();
  routes.get(
    '/',
    periodRoute<SkillListResponse>(context, async (query) => ({
      list: await skills.list(query),
    })),
  );
  routes.get('/:name', async (c) => {
    const query = skillQuery((name) => c.req.query(name));
    if (query === undefined) return c.json(INVALID_QUERY, 400);
    const name = c.req.param('name');
    return answerLoaded<SkillResponse>(c, context, async () => ({
      skill: await skills.detail(name, query),
    }));
  });
  return routes;
}
