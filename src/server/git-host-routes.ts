import { type Context, Hono } from 'hono';
import type {
  CollectionResponse,
  CollectionStatus,
} from '../git-host/types.ts';
import type { ApiContext } from './api-context.ts';
import type { AuthEnv } from './auth-routes.ts';

export interface CollectionViewer {
  manager: boolean;
}

export interface GitHostSource {
  status: (viewer: CollectionViewer) => Promise<CollectionStatus>;
  refresh: () => Promise<void>;
}

export function gitHostRoutes(
  gitHost: GitHostSource,
  { refreshSeconds, fromDatabase }: ApiContext,
): Hono<AuthEnv> {
  const routes = new Hono<AuthEnv>();
  async function reply(viewer: CollectionViewer): Promise<CollectionResponse> {
    return fromDatabase(async () => ({
      status: 'ok',
      refreshSeconds,
      ...(await gitHost.status(viewer)),
    }));
  }
  const viewerOf = (c: Context<AuthEnv>): CollectionViewer => ({
    manager: c.get('account').role === 'manager',
  });
  routes.get('/', async (c) => {
    const body = await reply(viewerOf(c));
    return c.json(body, body.status === 'ok' ? 200 : 503);
  });
  routes.post('/refresh', async (c) => {
    await gitHost.refresh();
    const body = await reply(viewerOf(c));
    return c.json(body, body.status === 'ok' ? 200 : 503);
  });
  return routes;
}
