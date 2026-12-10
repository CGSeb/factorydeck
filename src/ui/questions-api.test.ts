import { describe, expect, it, vi } from 'vitest';
import { queuedJobView } from './job-fixtures.ts';
import { SERVER_UNREACHABLE } from './auth-api.ts';
import { questionsAnswerer, questionsReader } from './questions-api.ts';
import { questionsComment } from './questions-fixtures.ts';

function answer(status: number, body?: unknown): typeof fetch {
  return vi.fn<typeof fetch>(() =>
    Promise.resolve(
      new Response(body === undefined ? 'not json' : JSON.stringify(body), {
        status,
      }),
    ),
  );
}

const unreachable = vi.fn<typeof fetch>(() =>
  Promise.reject(new TypeError('Failed to fetch')),
);

const KEY = { project: '/home/dev/example-app', reference: '41' };

describe('questionsReader', () => {
  it('reads the questions of the issue with its project', async () => {
    const fetchImpl = answer(200, {
      questions: questionsComment,
      gitHost: 'gitlab',
    });
    expect(await questionsReader(fetchImpl)(KEY)).toEqual({
      status: 'ok',
      questions: questionsComment,
      gitHost: 'gitlab',
      tracker: null,
    });
    expect(fetchImpl).toHaveBeenCalledWith(
      '/api/features/41/questions?project=%2Fhome%2Fdev%2Fexample-app',
    );
  });

  it('reads no questions from null and from a 404', async () => {
    expect(
      await questionsReader(
        answer(200, { questions: null, gitHost: 'github' }),
      )(KEY),
    ).toEqual({
      status: 'ok',
      questions: null,
      gitHost: 'github',
      tracker: null,
    });
    expect(
      await questionsReader(answer(200, { questions: null }))(KEY),
    ).toEqual({ status: 'ok', questions: null, gitHost: null, tracker: null });
    expect(
      await questionsReader(answer(404, { error: 'Issue not found' }))(KEY),
    ).toEqual({ status: 'ok', questions: null, gitHost: null, tracker: null });
  });

  it('reads the tracker of a Linear ticket, with or without a known git host', async () => {
    expect(
      await questionsReader(
        answer(200, {
          questions: questionsComment,
          gitHost: 'github',
          tracker: 'linear',
        }),
      )(KEY),
    ).toEqual({
      status: 'ok',
      questions: questionsComment,
      gitHost: 'github',
      tracker: 'linear',
    });
    expect(
      await questionsReader(
        answer(200, {
          questions: questionsComment,
          gitHost: null,
          tracker: 'linear',
        }),
      )(KEY),
    ).toEqual({
      status: 'ok',
      questions: questionsComment,
      gitHost: null,
      tracker: 'linear',
    });
    expect(
      await questionsReader(
        answer(200, { questions: questionsComment, gitHost: null }),
      )(KEY),
    ).toEqual({ status: 'failed', message: SERVER_UNREACHABLE });
  });

  it('reads the tracker of a Jira ticket', async () => {
    expect(
      await questionsReader(
        answer(200, {
          questions: questionsComment,
          gitHost: 'github',
          tracker: 'jira',
        }),
      )(KEY),
    ).toEqual({
      status: 'ok',
      questions: questionsComment,
      gitHost: 'github',
      tracker: 'jira',
    });
    expect(
      await questionsReader(
        answer(200, { questions: null, gitHost: null, tracker: 'jira' }),
      )(KEY),
    ).toEqual({
      status: 'ok',
      questions: null,
      gitHost: null,
      tracker: 'jira',
    });
  });

  it('gives the git host message of a 502, the database on a 503, the server otherwise', async () => {
    expect(
      await questionsReader(answer(502, { error: 'Bad token' }))(KEY),
    ).toEqual({ status: 'failed', message: 'Bad token' });
    expect(await questionsReader(answer(503, { error: 'x' }))(KEY)).toEqual({
      status: 'failed',
      message: 'Database unreachable. Try again in a moment.',
    });
    expect(await questionsReader(unreachable)(KEY)).toEqual({
      status: 'failed',
      message: 'Could not reach the server',
    });
    expect(await questionsReader(answer(500))(KEY)).toEqual({
      status: 'failed',
      message: 'Could not reach the server',
    });
    expect(
      await questionsReader(answer(200, { questions: { url: 1 } }))(KEY),
    ).toEqual({ status: 'failed', message: 'Could not reach the server' });
  });
});

describe('questionsAnswerer', () => {
  it('posts the answer to the issue with its project and gives the job', async () => {
    const fetchImpl = answer(201, queuedJobView);
    expect(await questionsAnswerer(fetchImpl)(KEY, 'Yes, both.')).toEqual({
      status: 'posted',
      jobId: queuedJobView.id,
      job: {
        id: queuedJobView.id,
        state: 'queued',
        cancelRequested: false,
        kind: queuedJobView.kind,
        pausedUntil: null,
      },
    });
    expect(fetchImpl).toHaveBeenCalledWith(
      '/api/features/41/answer?project=%2Fhome%2Fdev%2Fexample-app',
      {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ answer: 'Yes, both.' }),
      },
    );
  });

  it('gives the posted job of a 201 whatever its state, with no header job once it ended', async () => {
    expect(
      await questionsAnswerer(
        answer(201, { ...queuedJobView, state: 'failed' }),
      )(KEY, 'Yes'),
    ).toEqual({ status: 'posted', jobId: queuedJobView.id, job: null });
  });

  it('keeps the labels warning of a 201', async () => {
    const outcome = await questionsAnswerer(
      answer(201, { ...queuedJobView, warning: 'Labels stayed' }),
    )(KEY, 'Yes');
    expect(outcome).toMatchObject({
      status: 'posted',
      warning: 'Labels stayed',
    });
  });

  it('shows a 4xx error as it is, with the job of a 409', async () => {
    expect(
      await questionsAnswerer(
        answer(400, { error: 'Answer must be at most 20000 characters' }),
      )(KEY, 'x'),
    ).toEqual({
      status: 'refused',
      message: 'Answer must be at most 20000 characters',
    });
    expect(
      await questionsAnswerer(
        answer(409, { error: 'Issue #41 already has a job', jobId: 9 }),
      )(KEY, 'x'),
    ).toEqual({
      status: 'refused',
      message: 'Issue #41 already has a job',
      jobId: 9,
    });
  });

  it('keeps the URL of a posted comment whatever the refusal', async () => {
    const commentUrl =
      'https://github.com/example-org/example-app/issues/41#c1';
    expect(
      await questionsAnswerer(
        answer(409, {
          error: 'Issue #41 already has a job',
          jobId: 9,
          commentUrl,
        }),
      )(KEY, 'x'),
    ).toEqual({
      status: 'refused',
      message: 'Issue #41 already has a job',
      jobId: 9,
      commentUrl,
    });
    expect(
      await questionsAnswerer(
        answer(503, { error: 'Database unreachable', commentUrl }),
      )(KEY, 'x'),
    ).toEqual({
      status: 'refused',
      message: 'Database unreachable. Try again in a moment.',
      commentUrl,
    });
    expect(
      await questionsAnswerer(
        answer(409, { error: 'x', commentUrl: 'javascript:alert(1)' }),
      )(KEY, 'x'),
    ).toEqual({ status: 'refused', message: 'x' });
  });

  it('reads Could not reach the server with no answer or another one', async () => {
    const unreached = {
      status: 'refused',
      message: 'Could not reach the server',
    };
    expect(await questionsAnswerer(unreachable)(KEY, 'x')).toEqual(unreached);
    expect(
      await questionsAnswerer(answer(502, { error: 'Bad token' }))(KEY, 'x'),
    ).toEqual(unreached);
    expect(await questionsAnswerer(answer(404))(KEY, 'x')).toEqual(unreached);
    expect(await questionsAnswerer(answer(201, {}))(KEY, 'x')).toEqual(
      unreached,
    );
  });
});
