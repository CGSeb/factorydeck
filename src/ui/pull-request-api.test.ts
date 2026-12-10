import { describe, expect, it, vi } from 'vitest';
import { queuedJobView } from './job-fixtures.ts';
import {
  changesAsker,
  pullRequestMerger,
  pullRequestReader,
} from './pull-request-api.ts';
import { livePullRequest } from './pull-request-fixtures.ts';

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
const DATABASE = 'Database unreachable. Try again in a moment.';
const SERVER = 'Could not reach the server';

describe('pullRequestReader', () => {
  it('reads the live pull request of the issue with its project', async () => {
    const fetchImpl = answer(200, {
      pullRequest: { ...livePullRequest, state: 'open', extra: 1 },
    });
    expect(await pullRequestReader(fetchImpl)(KEY)).toEqual({
      status: 'ok',
      pullRequest: livePullRequest,
    });
    expect(fetchImpl).toHaveBeenCalledWith(
      '/api/features/41/pull-request?project=%2Fhome%2Fdev%2Fexample-app',
      undefined,
    );
  });

  it('reads null, and a 404 as missing', async () => {
    expect(
      await pullRequestReader(answer(200, { pullRequest: null }))(KEY),
    ).toEqual({ status: 'ok', pullRequest: null });
    expect(
      await pullRequestReader(answer(404, { error: 'Issue not found' }))(KEY),
    ).toEqual({ status: 'missing' });
  });

  it('gives the git host message of a 502, the database on a 503, the server otherwise', async () => {
    expect(
      await pullRequestReader(answer(502, { error: 'Bad credentials' }))(KEY),
    ).toEqual({ status: 'failed', message: 'Bad credentials' });
    expect(await pullRequestReader(answer(503, { error: 'x' }))(KEY)).toEqual({
      status: 'failed',
      message: DATABASE,
    });
    expect(await pullRequestReader(unreachable)(KEY)).toEqual({
      status: 'failed',
      message: SERVER,
    });
    expect(await pullRequestReader(answer(500))(KEY)).toEqual({
      status: 'failed',
      message: SERVER,
    });
  });

  it('refuses a malformed pull request', async () => {
    expect(
      await pullRequestReader(
        answer(200, {
          pullRequest: { ...livePullRequest, mergeMethod: 'fast-forward' },
        }),
      )(KEY),
    ).toEqual({ status: 'failed', message: SERVER });
    expect(
      await pullRequestReader(
        answer(200, {
          pullRequest: { ...livePullRequest, url: 'javascript:alert(1)' },
        }),
      )(KEY),
    ).toEqual({ status: 'failed', message: SERVER });
  });
});

describe('pullRequestMerger', () => {
  it('posts the head it read', async () => {
    const fetchImpl = answer(200, { merged: true });
    expect(await pullRequestMerger(fetchImpl)(KEY, 'a1b2c3d')).toEqual({
      status: 'merged',
    });
    expect(fetchImpl).toHaveBeenCalledWith(
      '/api/features/41/merge?project=%2Fhome%2Fdev%2Fexample-app',
      {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ headSha: 'a1b2c3d' }),
      },
    );
  });

  it('offers Reload on every 409 and not otherwise', async () => {
    expect(
      await pullRequestMerger(answer(409, { error: 'Checks have not passed' }))(
        KEY,
        'a',
      ),
    ).toEqual({
      status: 'refused',
      message: 'Checks have not passed',
      reload: true,
    });
    expect(
      await pullRequestMerger(answer(502, { error: 'Base branch protected' }))(
        KEY,
        'a',
      ),
    ).toEqual({
      status: 'refused',
      message: 'Base branch protected',
      reload: false,
    });
    expect(await pullRequestMerger(answer(503, {}))(KEY, 'a')).toEqual({
      status: 'refused',
      message: DATABASE,
      reload: false,
    });
    expect(await pullRequestMerger(unreachable)(KEY, 'a')).toEqual({
      status: 'refused',
      message: SERVER,
      reload: false,
    });
  });
});

describe('changesAsker', () => {
  it('posts the comment and gives the queued job', async () => {
    const fetchImpl = answer(201, queuedJobView);
    const outcome = await changesAsker(fetchImpl)(KEY, 'Rename it.');
    expect(outcome).toEqual({
      status: 'posted',
      jobId: queuedJobView.id,
      job: {
        id: queuedJobView.id,
        state: 'queued',
        cancelRequested: queuedJobView.cancelRequested,
        kind: queuedJobView.kind,
        pausedUntil: null,
      },
    });
    expect(fetchImpl).toHaveBeenCalledWith(
      '/api/features/41/changes?project=%2Fhome%2Fdev%2Fexample-app',
      {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ comment: 'Rename it.' }),
      },
    );
  });

  it('gives the server message of a refusal and the job of a 409', async () => {
    expect(
      await changesAsker(
        answer(400, { error: 'Comment must be at most 20000 characters' }),
      )(KEY, 'x'),
    ).toEqual({
      status: 'refused',
      message: 'Comment must be at most 20000 characters',
    });
    expect(
      await changesAsker(
        answer(409, { error: 'Issue #41 already has a job', jobId: 7 }),
      )(KEY, 'x'),
    ).toEqual({
      status: 'refused',
      message: 'Issue #41 already has a job',
      jobId: 7,
    });
  });

  it('says the comment is posted without a job on a 503 with its link', async () => {
    expect(
      await changesAsker(
        answer(503, {
          error: 'Database unavailable',
          commentUrl: 'https://github.com/o/r/pull/9#c1',
        }),
      )(KEY, 'x'),
    ).toEqual({
      status: 'refused',
      message:
        'Your comment is posted, but no job was queued: the database did not answer.',
      commentUrl: 'https://github.com/o/r/pull/9#c1',
    });
    expect(await changesAsker(answer(503, {}))(KEY, 'x')).toEqual({
      status: 'refused',
      message: DATABASE,
    });
    expect(await changesAsker(unreachable)(KEY, 'x')).toEqual({
      status: 'refused',
      message: SERVER,
    });
  });
});
