import type { Hono } from 'hono';
import { HEARTBEAT_SECONDS, checkHeartbeat } from '../runners/heartbeat.ts';
import type { RecordHeartbeat } from '../runners/store.ts';
import type { ApiContext } from './api-context.ts';
import { RUN_LOGIN } from './cli-caller.ts';
import type { CliEnv } from './cli-routes.ts';
import { jsonObject } from './route-helpers.ts';

export const RESTARTED_ELSEWHERE = 'This runner was restarted elsewhere';

export function runnerRoutes(
  routes: Hono<CliEnv>,
  record: RecordHeartbeat,
  { fromDatabase }: ApiContext,
): void {
  routes.post('/runner/heartbeat', async (c) => {
    const checked = checkHeartbeat(await jsonObject(c));
    if (!checked.ok) {
      return c.json({ error: checked.error, field: checked.field }, 400);
    }
    const owner = c.get('owner');
    const result = await fromDatabase(() => record(owner, checked.heartbeat));
    switch (result.status) {
      case 'unreachable':
        return c.json(result, 503);
      case 'connection-gone':
        return c.json({ error: RUN_LOGIN }, 401);
      case 'restarted-elsewhere':
        return c.json({ error: RESTARTED_ELSEWHERE }, 409);
      case 'recorded':
        return c.json(
          {
            runnerId: result.runnerId,
            heartbeatSeconds: HEARTBEAT_SECONDS,
            cancel: result.cancel,
            drop: result.drop,
          },
          200,
        );
    }
  });
}
