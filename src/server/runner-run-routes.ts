import type { Hono } from 'hono';
import { checkClaim } from '../runners/claim-check.ts';
import { checkCompletion } from '../runners/complete.ts';
import { checkEvents } from '../runners/events.ts';
import { UNTIL_ERROR, checkPause } from '../runners/pause.ts';
import type { RunnerRuns } from '../runners/protocol.ts';
import { RUN_ENDED, RUN_NOT_FOUND } from '../runners/run-end.ts';
import type { ApiContext } from './api-context.ts';
import type { CliEnv } from './cli-routes.ts';
import { pathId } from './path-id.ts';
import { RESTARTED_ELSEWHERE } from './runner-routes.ts';
import { jsonObject } from './route-helpers.ts';

const NOT_FOUND = { error: RUN_NOT_FOUND };
const ENDED = { error: RUN_ENDED };

type Routes = Hono<CliEnv>;

function claimRoute(
  routes: Routes,
  runs: RunnerRuns,
  { fromDatabase }: ApiContext,
): void {
  routes.post('/runner/claim', async (c) => {
    const checked = checkClaim(await jsonObject(c));
    if (!checked.ok) {
      return c.json({ error: checked.error, field: checked.field }, 400);
    }
    const owner = c.get('owner');
    const result = await fromDatabase(() => runs.claim(owner, checked.claim));
    switch (result.status) {
      case 'unreachable':
        return c.json(result, 503);
      case 'no-runner':
        return c.json({ error: 'Send a heartbeat first' }, 409);
      case 'restarted-elsewhere':
        return c.json({ error: RESTARTED_ELSEWHERE }, 409);
      case 'nothing':
        return c.body(null, 204);
      case 'claimed':
        return c.json({ run: result.run }, 200);
    }
  });
}

function eventsRoute(
  routes: Routes,
  runs: RunnerRuns,
  { fromDatabase }: ApiContext,
): void {
  routes.post('/runner/runs/:id/events', async (c) => {
    const bytes = (await c.req.arrayBuffer()).byteLength;
    const checked = checkEvents(await jsonObject(c), bytes);
    const runId = pathId(c.req.param('id'));
    const owner = c.get('owner');
    const result = await fromDatabase(() => runs.events(owner, runId, checked));
    switch (result.status) {
      case 'unreachable':
        return c.json(result, 503);
      case 'not-found':
        return c.json(NOT_FOUND, 404);
      case 'ended':
        return c.json(ENDED, 409);
      case 'too-large':
        return c.json({ error: 'Batch too large', limit: result.limit }, 413);
      case 'invalid':
        return c.json({ error: 'Invalid event' }, 400);
      case 'differs':
        return c.json(
          {
            error: `Event ${String(result.sequence)} differs from the stored one`,
          },
          409,
        );
      case 'gap':
        return c.json(
          { error: `Events after ${String(result.cursor)} are missing` },
          409,
        );
      case 'stored':
        return c.json({ cursor: result.cursor }, 200);
    }
  });
}

function pauseRoute(
  routes: Routes,
  runs: RunnerRuns,
  { fromDatabase }: ApiContext,
): void {
  routes.post('/runner/runs/:id/pause', async (c) => {
    const checked = checkPause(await jsonObject(c));
    const runId = pathId(c.req.param('id'));
    const owner = c.get('owner');
    const result = await fromDatabase(() => runs.pause(owner, runId, checked));
    switch (result.status) {
      case 'unreachable':
        return c.json(result, 503);
      case 'not-found':
        return c.json(NOT_FOUND, 404);
      case 'ended':
        return c.json(ENDED, 409);
      case 'invalid':
        return c.json({ error: UNTIL_ERROR, field: 'until' }, 400);
      case 'paused':
        return c.json({}, 200);
    }
  });
}

function completeRoute(
  routes: Routes,
  runs: RunnerRuns,
  { fromDatabase }: ApiContext,
): void {
  routes.post('/runner/runs/:id/complete', async (c) => {
    const completion = checkCompletion(await jsonObject(c));
    const runId = pathId(c.req.param('id'));
    const owner = c.get('owner');
    const result = await fromDatabase(() =>
      runs.complete(owner, runId, completion),
    );
    switch (result.status) {
      case 'unreachable':
        return c.json(result, 503);
      case 'not-found':
        return c.json(NOT_FOUND, 404);
      case 'invalid':
        return c.json({ error: 'Invalid completion' }, 400);
      case 'ended':
        return c.json(ENDED, 409);
      case 'completed':
        return c.json({}, 200);
    }
  });
}

export function runnerRunRoutes(
  routes: Routes,
  runs: RunnerRuns,
  context: ApiContext,
): void {
  claimRoute(routes, runs, context);
  eventsRoute(routes, runs, context);
  pauseRoute(routes, runs, context);
  completeRoute(routes, runs, context);
}
