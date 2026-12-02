import { describe, expect, it } from 'vitest';
import {
  jobCanceller,
  jobLoader,
  jobRerunner,
  runEventsLoader,
} from './job-api.ts';
import {
  finishedJob,
  finishedRun,
  runningJob,
  someEvents,
} from './job-fixtures.ts';
import { projectTarget } from './project-param.ts';

function answering(status: number, body?: unknown) {
  const calls: { path: string; method: string }[] = [];
  const fetchImpl: typeof fetch = (input, init) => {
    calls.push({
      path: typeof input === 'string' ? input : '',
      method: init?.method ?? 'GET',
    });
    return Promise.resolve(
      new Response(body === undefined ? null : JSON.stringify(body), {
        status,
      }),
    );
  };
  return { fetchImpl, calls };
}

const failing: typeof fetch = () => Promise.reject(new Error('offline'));

describe('choosing a project on a job page', () => {
  it('goes back to the jobs list', () => {
    expect(
      projectTarget({ pathname: '/jobs/12', search: '?run=2' }, 'shop'),
    ).toBe('/jobs?project=shop');
  });
});

describe('jobLoader', () => {
  it('reads the job and its runs', async () => {
    const body = {
      status: 'ok',
      refreshSeconds: 30,
      job: finishedJob,
      runs: [finishedRun],
    };
    const { fetchImpl, calls } = answering(200, body);
    expect(await jobLoader(fetchImpl)(6)).toEqual(body);
    expect(calls).toEqual([{ path: '/api/jobs/6', method: 'GET' }]);
  });

  it('reads an unknown job', async () => {
    const { fetchImpl } = answering(404, { error: 'Job not found' });
    expect(await jobLoader(fetchImpl)(6)).toEqual({
      status: 'not-found',
      refreshSeconds: 60,
    });
  });

  it('reads an unreachable database', async () => {
    const { fetchImpl } = answering(503, {
      status: 'unreachable',
      refreshSeconds: 10,
    });
    expect(await jobLoader(fetchImpl)(6)).toEqual({
      status: 'unreachable',
      refreshSeconds: 10,
    });
  });

  it('gives nothing for a malformed answer or a network error', async () => {
    const { fetchImpl } = answering(200, {
      status: 'ok',
      refreshSeconds: 30,
      job: { ...finishedJob, state: 'done' },
      runs: [],
    });
    expect(await jobLoader(fetchImpl)(6)).toBeUndefined();
    expect(await jobLoader(failing)(6)).toBeUndefined();
  });
});

describe('runEventsLoader', () => {
  it('reads a page of events after a cursor', async () => {
    const body = { cursor: 6, events: someEvents, ended: false };
    const { fetchImpl, calls } = answering(200, body);
    expect(await runEventsLoader(fetchImpl)(3, 11, 0)).toEqual(body);
    expect(calls[0]?.path).toBe('/api/jobs/3/runs/11/events?after=0');
  });

  it('gives nothing for a refusal or a network error', async () => {
    const { fetchImpl } = answering(503, { status: 'unreachable' });
    expect(await runEventsLoader(fetchImpl)(3, 11, 4)).toBeUndefined();
    expect(await runEventsLoader(failing)(3, 11, 4)).toBeUndefined();
  });
});

describe('job actions', () => {
  it('posts a cancel and reads the job of the answer', async () => {
    const { fetchImpl, calls } = answering(200, runningJob);
    expect(await jobCanceller(fetchImpl)(3)).toEqual({
      status: 'done',
      job: runningJob,
    });
    expect(calls).toEqual([{ path: '/api/jobs/3/cancel', method: 'POST' }]);
  });

  it('posts a run again', async () => {
    const { fetchImpl, calls } = answering(200, runningJob);
    await jobRerunner(fetchImpl)(3);
    expect(calls).toEqual([{ path: '/api/jobs/3/rerun', method: 'POST' }]);
  });

  it("shows the API's message and the job it names", async () => {
    const { fetchImpl } = answering(409, {
      error: 'Issue #46 already has a job',
      jobId: 9,
    });
    expect(await jobRerunner(fetchImpl)(6)).toEqual({
      status: 'refused',
      message: 'Issue #46 already has a job',
      jobId: 9,
    });
    const ended = answering(409, { error: 'This job has already ended' });
    expect(await jobCanceller(ended.fetchImpl)(6)).toEqual({
      status: 'refused',
      message: 'This job has already ended',
    });
  });

  it('reads an unreachable database and a network error', async () => {
    const { fetchImpl } = answering(503, { status: 'unreachable' });
    expect(await jobCanceller(fetchImpl)(6)).toEqual({
      status: 'refused',
      message: 'Database unreachable. Try again in a moment.',
    });
    expect(await jobRerunner(failing)(6)).toEqual({
      status: 'refused',
      message: 'Could not reach the server',
    });
  });
});
