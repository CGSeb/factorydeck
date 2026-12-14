import { type Context, Hono } from 'hono';
import {
  type IssueRefusal,
  JOB_FILTERS,
  type JobFilter,
  type JobStore,
} from '../runners/job-types.ts';
import {
  MAX_ISSUE_NUMBER,
  displayReference,
  parseReference,
  referenceOf,
} from '../issues/reference.ts';
import type { ApiContext } from './api-context.ts';
import type { AuthEnv } from './auth-routes.ts';
import { pathId } from './path-id.ts';
import { jsonObject } from './route-helpers.ts';

const JOB_NOT_FOUND = { error: 'Job not found' };
const PROJECT_NOT_FOUND = { error: 'Project not found' };
const RUN_NOT_FOUND = { error: 'Run not found' };

function afterOf(value: string | undefined): number | undefined {
  if (value === undefined) return 0;
  if (!/^[0-9]+$/.test(value)) return undefined;
  const after = Number(value);
  return Number.isSafeInteger(after) ? after : undefined;
}

type JobRequest =
  | { ok: true; project: string; issue: string }
  | { ok: false; error: string; field: string };

export function jobRequest(body: Record<string, unknown>): JobRequest {
  const { project, issue } = body;
  if (typeof project !== 'string' || project === '') {
    return { ok: false, error: 'Project is required', field: 'project' };
  }
  const reference = issueReference(issue);
  if (reference === null) {
    return {
      ok: false,
      error: 'Issue must be a positive whole number',
      field: 'issue',
    };
  }
  return { ok: true, project, issue: reference };
}

function issueReference(issue: unknown): string | null {
  if (typeof issue === 'string') return parseReference(issue);
  return typeof issue === 'number' &&
    Number.isInteger(issue) &&
    issue >= 1 &&
    issue <= MAX_ISSUE_NUMBER
    ? referenceOf(issue)
    : null;
}

function isJobFilter(value: string): value is JobFilter {
  return (JOB_FILTERS as readonly string[]).includes(value);
}

function refused(c: Context, refusal: IssueRefusal) {
  const issue = displayReference(refusal.issue);
  switch (refusal.status) {
    case 'not-collected':
      return c.json({ error: `Issue ${issue} was not collected` }, 404);
    case 'closed':
      return c.json({ error: `Issue ${issue} is closed` }, 409);
    case 'has-job':
      return c.json(
        {
          error: `Issue ${issue} already has a job`,
          jobId: refusal.jobId,
        },
        409,
      );
  }
}

type Routes = Hono<AuthEnv>;

function readRoutes(
  routes: Routes,
  store: JobStore,
  { refreshSeconds, fromDatabase }: ApiContext,
): void {
  routes.get('/', async (c) => {
    const state = c.req.query('state') || undefined;
    if (state !== undefined && !isJobFilter(state)) {
      return c.json({ error: 'Unknown state' }, 400);
    }
    const project = c.req.query('project') || undefined;
    const result = await fromDatabase(() => store.list({ project, state }));
    if ('status' in result) return c.json(result, 503);
    return c.json({ status: 'ok', refreshSeconds, ...result }, 200);
  });
  routes.get('/:id', async (c) => {
    const id = pathId(c.req.param('id'));
    if (id === undefined) return c.json(JOB_NOT_FOUND, 404);
    const result = await fromDatabase(async () => ({
      found: await store.detail(id),
    }));
    if ('status' in result) return c.json(result, 503);
    if (result.found === undefined) return c.json(JOB_NOT_FOUND, 404);
    return c.json({ status: 'ok', refreshSeconds, ...result.found }, 200);
  });
  routes.get('/:id/runs/:runId/events', async (c) => {
    const after = afterOf(c.req.query('after'));
    if (after === undefined) {
      return c.json({ error: 'after must be a whole number' }, 400);
    }
    const id = pathId(c.req.param('id'));
    if (id === undefined) return c.json(JOB_NOT_FOUND, 404);
    const runId = pathId(c.req.param('runId'));
    const result = await fromDatabase(() => store.events(id, runId, after));
    if (result.status === 'unreachable') return c.json(result, 503);
    if (result.status === 'no-job') return c.json(JOB_NOT_FOUND, 404);
    if (result.status === 'no-run') return c.json(RUN_NOT_FOUND, 404);
    const { cursor, events, ended } = result;
    return c.json({ cursor, events, ended }, 200);
  });
}

function createRoute(
  routes: Routes,
  store: JobStore,
  { fromDatabase }: ApiContext,
): void {
  routes.post('/', async (c) => {
    const request = jobRequest(await jsonObject(c));
    if (!request.ok) {
      return c.json({ error: request.error, field: request.field }, 400);
    }
    const { project, issue } = request;
    const by = c.get('account').id;
    const result = await fromDatabase(() =>
      store.create({ project, issue, by }),
    );
    switch (result.status) {
      case 'unreachable':
        return c.json(result, 503);
      case 'no-project':
        return c.json(PROJECT_NOT_FOUND, 404);
      case 'created':
        return c.json(result.job, 201);
      case 'not-collected':
      case 'closed':
      case 'has-job':
        return refused(c, result);
    }
  });
}

function cancelRoute(
  routes: Routes,
  store: JobStore,
  { fromDatabase }: ApiContext,
): void {
  routes.post('/:id/cancel', async (c) => {
    const id = pathId(c.req.param('id'));
    if (id === undefined) return c.json(JOB_NOT_FOUND, 404);
    const { id: accountId, name } = c.get('account');
    const result = await fromDatabase(() =>
      store.cancel(id, { id: accountId, name }),
    );
    switch (result.status) {
      case 'unreachable':
        return c.json(result, 503);
      case 'missing':
        return c.json(JOB_NOT_FOUND, 404);
      case 'ended':
        return c.json({ error: 'This job has already ended' }, 409);
      case 'no-project':
        return c.json(PROJECT_NOT_FOUND, 404);
      case 'cancelled':
        return c.json(result.job, 200);
    }
  });
}

function rerunRoute(
  routes: Routes,
  store: JobStore,
  { fromDatabase }: ApiContext,
): void {
  routes.post('/:id/rerun', async (c) => {
    const id = pathId(c.req.param('id'));
    if (id === undefined) return c.json(JOB_NOT_FOUND, 404);
    const result = await fromDatabase(() => store.rerun(id));
    switch (result.status) {
      case 'unreachable':
        return c.json(result, 503);
      case 'missing':
        return c.json(JOB_NOT_FOUND, 404);
      case 'not-ended':
        return c.json({ error: 'This job has not ended' }, 409);
      case 'no-project':
        return c.json(PROJECT_NOT_FOUND, 404);
      case 'queued':
        return c.json(result.job, 200);
      case 'not-collected':
      case 'closed':
      case 'has-job':
        return refused(c, result);
    }
  });
}

export function jobRoutes(store: JobStore, context: ApiContext): Routes {
  const routes: Routes = new Hono<AuthEnv>();
  readRoutes(routes, store, context);
  createRoute(routes, store, context);
  cancelRoute(routes, store, context);
  rerunRoute(routes, store, context);
  return routes;
}
