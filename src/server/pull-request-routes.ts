import { type Context, Hono } from 'hono';
import type {
  ChangesResult,
  MergeResult,
  PullRequestSource,
} from '../features/pull-requests.ts';
import { displayReference } from '../issues/reference.ts';
import { MAX_ANSWER_LENGTH, issueOf } from './answer-routes.ts';
import type { ApiContext } from './api-context.ts';
import type { AuthEnv } from './auth-routes.ts';
import { jsonObject } from './route-helpers.ts';

type Refusal = Exclude<
  MergeResult | ChangesResult,
  { status: 'merged' | 'created' }
>;

type CommentText =
  { ok: true; text: string } | { ok: false; error: string; field: 'comment' };

export function commentText(body: Record<string, unknown>): CommentText {
  const raw = body['comment'];
  const text = typeof raw === 'string' ? raw.replaceAll('\0', '').trim() : '';
  if (text === '') {
    return { ok: false, error: 'Comment is required', field: 'comment' };
  }
  if (text.length > MAX_ANSWER_LENGTH) {
    return {
      ok: false,
      error: `Comment must be at most ${String(MAX_ANSWER_LENGTH)} characters`,
      field: 'comment',
    };
  }
  return { ok: true, text };
}

function headShaOf(body: Record<string, unknown>): string | undefined {
  const raw = body['headSha'];
  return typeof raw === 'string' && raw !== '' ? raw : undefined;
}

function refused(c: Context, result: Refusal, issue: string) {
  switch (result.status) {
    case 'no-project':
      return c.json({ error: 'Project not found' }, 404);
    case 'no-issue':
      return c.json({ error: 'Issue not found' }, 404);
    case 'no-request':
      return c.json(
        { error: `No open pull request for issue ${displayReference(issue)}` },
        404,
      );
    case 'has-job':
      return c.json(
        {
          error: `Issue ${displayReference(issue)} already has a job`,
          jobId: result.jobId,
          ...(result.commentUrl === undefined
            ? {}
            : { commentUrl: result.commentUrl }),
        },
        409,
      );
    case 'no-token':
      return c.json({ error: result.error }, 409);
    case 'refused':
      return c.json({ error: result.error }, 502);
    case 'changed':
      return c.json({ error: 'The pull request changed: reload it' }, 409);
    case 'draft':
      return c.json({ error: 'The pull request is a draft' }, 409);
    case 'checks':
      return c.json({ error: 'Checks have not passed' }, 409);
    case 'conflicts':
      return c.json({ error: 'The pull request cannot be merged' }, 409);
  }
}

async function changes(
  c: Context<AuthEnv>,
  pullRequests: PullRequestSource,
  { fromDatabase }: ApiContext,
) {
  const text = commentText(await jsonObject(c));
  if (!text.ok) return c.json({ error: text.error, field: text.field }, 400);
  const number = c.req.param('number') ?? '';
  const { id, name } = c.get('account');
  let commentUrl: string | undefined;
  const result = await fromDatabase(() =>
    pullRequests.changes(
      {
        project: c.req.query('project') ?? '',
        issue: issueOf(number),
        comment: text.text,
        by: { id, name },
      },
      (url) => {
        commentUrl = url;
      },
    ),
  );
  if (result.status === 'unreachable') {
    return c.json(
      commentUrl === undefined
        ? result
        : { error: 'Database unavailable', commentUrl },
      503,
    );
  }
  if (result.status === 'created') return c.json(result.job, 201);
  return refused(c, result, number);
}

export function pullRequestRoutes(
  pullRequests: PullRequestSource,
  context: ApiContext,
): Hono<AuthEnv> {
  const { fromDatabase } = context;
  const routes = new Hono<AuthEnv>();
  routes.get('/:number/pull-request', async (c) => {
    const result = await fromDatabase(() =>
      pullRequests.pullRequest({
        project: c.req.query('project') ?? '',
        issue: issueOf(c.req.param('number')),
      }),
    );
    if (result.status === 'unreachable') return c.json(result, 503);
    if (result.status === 'ok') {
      return c.json({ pullRequest: result.pullRequest }, 200);
    }
    return refused(c, result, c.req.param('number'));
  });
  routes.post('/:number/merge', async (c) => {
    const headSha = headShaOf(await jsonObject(c));
    if (headSha === undefined) {
      return c.json({ error: 'headSha is required' }, 400);
    }
    const number = c.req.param('number');
    const result = await fromDatabase(() =>
      pullRequests.merge({
        project: c.req.query('project') ?? '',
        issue: issueOf(number),
        headSha,
      }),
    );
    if (result.status === 'unreachable') return c.json(result, 503);
    if (result.status === 'merged') return c.json({ merged: true }, 200);
    return refused(c, result, number);
  });
  routes.post('/:number/changes', (c) => changes(c, pullRequests, context));
  return routes;
}
