import { describe, expect, it, vi } from 'vitest';
import { issueBuilder } from './build-api.ts';
import { queuedJobView } from './job-fixtures.ts';

function answer(status: number, body?: unknown): typeof fetch {
  return vi.fn<typeof fetch>(() =>
    Promise.resolve(
      new Response(body === undefined ? 'not json' : JSON.stringify(body), {
        status,
      }),
    ),
  );
}

const KEY = { project: '/home/dev/example-app', reference: '41' };

describe('issueBuilder', () => {
  it('posts the project and the issue number to /api/jobs', async () => {
    const fetchImpl = answer(201, queuedJobView);
    await issueBuilder(fetchImpl)(KEY);
    expect(fetchImpl).toHaveBeenCalledWith('/api/jobs', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ project: KEY.project, issue: '41' }),
    });
  });

  it('gives the job of a 201 answer', async () => {
    expect(await issueBuilder(answer(201, queuedJobView))(KEY)).toEqual({
      status: 'queued',
      job: {
        id: queuedJobView.id,
        state: 'queued',
        cancelRequested: false,
        kind: queuedJobView.kind,
        pausedUntil: null,
      },
    });
  });

  it('keeps the kind of the job created, a fix for a bug', async () => {
    const outcome = await issueBuilder(
      answer(201, { ...queuedJobView, kind: 'fix', issueKind: 'bug' }),
    )(KEY);
    expect(outcome).toMatchObject({ status: 'queued', job: { kind: 'fix' } });
  });

  it('shows the error of a 4xx answer as it is, with the job of a 409', async () => {
    expect(
      await issueBuilder(
        answer(409, { error: 'Issue #41 already has a job', jobId: 7 }),
      )(KEY),
    ).toEqual({
      status: 'refused',
      message: 'Issue #41 already has a job',
      jobId: 7,
    });
    expect(
      await issueBuilder(
        answer(404, { error: 'Issue #41 was not collected', jobId: 7 }),
      )(KEY),
    ).toEqual({ status: 'refused', message: 'Issue #41 was not collected' });
  });

  it('reads a 503 as an unreachable database', async () => {
    expect(
      await issueBuilder(answer(503, { status: 'unreachable' }))(KEY),
    ).toEqual({
      status: 'refused',
      message: 'Database unreachable. Try again in a moment.',
    });
  });

  it.each([
    ['a 4xx without error', answer(400, { field: 'issue' })],
    ['a 4xx that is not JSON', answer(400)],
    ['a 500 with an error', answer(500, { error: 'Boom' })],
    ['a 200', answer(200, queuedJobView)],
    ['a 201 without a job', answer(201, { id: 3 })],
    [
      'no answer',
      vi.fn<typeof fetch>(() => Promise.reject(new TypeError('offline'))),
    ],
  ])('reads %s as a server out of reach', async (_case, fetchImpl) => {
    expect(await issueBuilder(fetchImpl)(KEY)).toEqual({
      status: 'refused',
      message: 'Could not reach the server',
    });
  });
});
