import type { IssueComment } from '../git-host/issue-host.ts';
import type { IssueJob } from '../runners/job-types.ts';
import type { GitHostKind } from '../team/host-cli.ts';
import { DATABASE_UNREACHABLE, SERVER_UNREACHABLE } from './auth-api.ts';
import type { BuildKey } from './build-api.ts';
import { isJob } from './job-api.ts';
import { linkTarget } from './markdown.ts';

export type QuestionsTracker = 'linear' | 'jira';

export type QuestionsOutcome =
  | {
      status: 'ok';
      questions: IssueComment | null;
      gitHost: GitHostKind | null;
      tracker: QuestionsTracker | null;
    }
  | { status: 'failed'; message: string };

export type AnswerOutcome =
  | {
      status: 'posted';
      jobId: number;
      job: IssueJob | null;
      warning?: string | undefined;
    }
  | {
      status: 'refused';
      message: string;
      jobId?: number | undefined;
      commentUrl?: string | undefined;
    };

export type ReadQuestions = (key: BuildKey) => Promise<QuestionsOutcome>;

export type AnswerQuestions = (
  key: BuildKey,
  answer: string,
) => Promise<AnswerOutcome>;

export interface QuestionsSources {
  readQuestions: ReadQuestions;
  answerQuestions: AnswerQuestions;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function issueUrl({ project, reference }: BuildKey, action: string): string {
  const query = new URLSearchParams({ project });
  return `/api/features/${encodeURIComponent(reference)}/${action}?${query.toString()}`;
}

async function bodyOf(response: Response): Promise<Record<string, unknown>> {
  const body: unknown = await response.json().catch(() => undefined);
  return isRecord(body) ? body : {};
}

function textOf(value: unknown): string | undefined {
  return typeof value === 'string' && value !== '' ? value : undefined;
}

function isComment(value: unknown): value is IssueComment {
  return (
    isRecord(value) &&
    typeof value['url'] === 'string' &&
    (value['author'] === null || typeof value['author'] === 'string') &&
    typeof value['createdAt'] === 'string' &&
    typeof value['body'] === 'string'
  );
}

function isGitHost(value: unknown): value is GitHostKind {
  return value === 'github' || value === 'gitlab';
}

const UNREACHED_READ: QuestionsOutcome = {
  status: 'failed',
  message: SERVER_UNREACHABLE,
};

function trackerOf(value: unknown): QuestionsTracker | null {
  return value === 'linear' || value === 'jira' ? value : null;
}

function questionsOf(body: Record<string, unknown>): QuestionsOutcome {
  const questions = body['questions'];
  const gitHost = body['gitHost'];
  const tracker = trackerOf(body['tracker']);
  if (questions !== null && !isComment(questions)) return UNREACHED_READ;
  if (isGitHost(gitHost)) {
    return { status: 'ok', questions, gitHost, tracker };
  }
  const noHost =
    (gitHost === undefined && questions === null) ||
    (gitHost === null && tracker !== null);
  if (noHost) return { status: 'ok', questions, gitHost: null, tracker };
  return UNREACHED_READ;
}

export function questionsReader(
  fetchImpl: typeof fetch = (...args) => fetch(...args),
): ReadQuestions {
  return async (key) => {
    let response: Response;
    try {
      response = await fetchImpl(issueUrl(key, 'questions'));
    } catch {
      return UNREACHED_READ;
    }
    if (response.status === 404) {
      return { status: 'ok', questions: null, gitHost: null, tracker: null };
    }
    if (response.status === 503) {
      return { status: 'failed', message: DATABASE_UNREACHABLE };
    }
    const body = await bodyOf(response);
    if (response.status === 200) return questionsOf(body);
    const error = textOf(body['error']);
    return response.status >= 400 && error !== undefined
      ? { status: 'failed', message: error }
      : UNREACHED_READ;
  };
}

function jobIdOf(status: number, value: unknown): number | undefined {
  return status === 409 &&
    typeof value === 'number' &&
    Number.isSafeInteger(value) &&
    value > 0
    ? value
    : undefined;
}

function commentUrlOf(value: unknown): string | undefined {
  const url = textOf(value);
  return url === undefined ? undefined : (linkTarget(url) ?? undefined);
}

function refusalOf(
  status: number,
  body: Record<string, unknown>,
): AnswerOutcome {
  const error = textOf(body['error']);
  const message =
    status === 503
      ? DATABASE_UNREACHABLE
      : status >= 400 && status < 500 && error !== undefined
        ? error
        : SERVER_UNREACHABLE;
  const jobId = jobIdOf(status, body['jobId']);
  const commentUrl = commentUrlOf(body['commentUrl']);
  return {
    status: 'refused',
    message,
    ...(jobId === undefined ? {} : { jobId }),
    ...(commentUrl === undefined ? {} : { commentUrl }),
  };
}

export function questionsAnswerer(
  fetchImpl: typeof fetch = (...args) => fetch(...args),
): AnswerQuestions {
  return async (key, answer) => {
    let response: Response;
    try {
      response = await fetchImpl(issueUrl(key, 'answer'), {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ answer }),
      });
    } catch {
      return { status: 'refused', message: SERVER_UNREACHABLE };
    }
    const body = await bodyOf(response);
    if (response.status !== 201) return refusalOf(response.status, body);
    if (!isJob(body)) {
      return { status: 'refused', message: SERVER_UNREACHABLE };
    }
    const warning = textOf(body['warning']);
    const { id, state, cancelRequested, kind, pausedUntil } = body;
    return {
      status: 'posted',
      jobId: id,
      job:
        state === 'queued' || state === 'running'
          ? { id, state, cancelRequested, kind, pausedUntil }
          : null,
      ...(warning === undefined ? {} : { warning }),
    };
  };
}
