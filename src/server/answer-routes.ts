import { type Context, Hono } from 'hono';
import { JIRA_ANSWERS_UNAVAILABLE } from '../features/answer-host.ts';
import type { AnswerResult, AnswerSource } from '../features/answers.ts';
import {
  displayReference,
  numberOf,
  parseReference,
} from '../issues/reference.ts';
import type { ApiContext } from './api-context.ts';
import type { AuthEnv } from './auth-routes.ts';
import { jsonObject } from './cli-body.ts';

export const MAX_ANSWER_LENGTH = 20_000;
const PROJECT_NOT_FOUND = { error: 'Project not found' };
const ISSUE_NOT_FOUND = { error: 'Issue not found' };

export function issueOf(value: string): number | undefined {
  const reference = parseReference(value);
  return reference === null ? undefined : (numberOf(reference) ?? undefined);
}

function referenceParam(value: string): string | undefined {
  return parseReference(value) ?? undefined;
}

type AnswerText =
  { ok: true; text: string } | { ok: false; error: string; field: 'answer' };

export function answerText(body: Record<string, unknown>): AnswerText {
  const raw = body['answer'];
  const text = typeof raw === 'string' ? raw.replaceAll('\0', '').trim() : '';
  if (text === '') {
    return { ok: false, error: 'Answer is required', field: 'answer' };
  }
  if (text.length > MAX_ANSWER_LENGTH) {
    return {
      ok: false,
      error: `Answer must be at most ${String(MAX_ANSWER_LENGTH)} characters`,
      field: 'answer',
    };
  }
  return { ok: true, text };
}

function answered(c: Context, result: AnswerResult, issue: string) {
  switch (result.status) {
    case 'created':
      return c.json(
        result.warning === undefined
          ? result.job
          : { ...result.job, warning: result.warning },
        201,
      );
    case 'no-project':
      return c.json(PROJECT_NOT_FOUND, 404);
    case 'no-issue':
      return c.json(ISSUE_NOT_FOUND, 404);
    case 'not-waiting':
      return c.json(
        {
          error: `Issue ${displayReference(issue)} is not waiting for a spec answer`,
        },
        409,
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
    case 'jira':
      return c.json({ error: JIRA_ANSWERS_UNAVAILABLE }, 409);
    case 'no-token':
      return c.json({ error: result.error }, 409);
    case 'refused':
      return c.json({ error: result.error }, 502);
  }
}

export function answerRoutes(
  answers: AnswerSource,
  { fromDatabase }: ApiContext,
): Hono<AuthEnv> {
  const routes = new Hono<AuthEnv>();
  routes.get('/:number/questions', async (c) => {
    const project = c.req.query('project') ?? '';
    const reference = referenceParam(c.req.param('number'));
    const result = await fromDatabase(() =>
      answers.questions({ project, reference }),
    );
    switch (result.status) {
      case 'unreachable':
        return c.json(result, 503);
      case 'ok': {
        const { questions, gitHost, tracker } = result;
        return c.json({ questions, gitHost, tracker }, 200);
      }
      case 'no-project':
        return c.json(PROJECT_NOT_FOUND, 404);
      case 'no-issue':
        return c.json(ISSUE_NOT_FOUND, 404);
      case 'jira':
        return c.json({ questions: null }, 200);
      case 'no-token':
        return c.json({ error: result.error }, 409);
      case 'refused':
        return c.json({ error: result.error }, 502);
    }
  });
  routes.post('/:number/answer', async (c) => {
    const text = answerText(await jsonObject(c));
    if (!text.ok) return c.json({ error: text.error, field: text.field }, 400);
    const number = c.req.param('number');
    const { id, name } = c.get('account');
    let commentUrl: string | undefined;
    const result = await fromDatabase(() =>
      answers.answer(
        {
          project: c.req.query('project') ?? '',
          reference: referenceParam(number),
          answer: text.text,
          by: { id, name },
        },
        (url) => {
          commentUrl = url;
        },
      ),
    );
    if (result.status === 'unreachable') {
      return c.json(
        commentUrl === undefined ? result : { ...result, commentUrl },
        503,
      );
    }
    return answered(c, result, number);
  });
  return routes;
}
