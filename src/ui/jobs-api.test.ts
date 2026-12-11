import { describe, expect, it } from 'vitest';
import { jobsLoader, jobsUrl, stateOf } from './jobs-api.ts';
import { countsOf, pausedJob, queuedJob, someJobs } from './jobs-fixtures.ts';
import { opensUnderWelcome } from './welcome-routes.ts';
import { sectionLinks } from './section-links.ts';
import { projectTarget } from './project-param.ts';

describe('choosing a project on /jobs', () => {
  it('keeps the state', () => {
    expect(
      projectTarget({ pathname: '/jobs', search: '?state=running' }, 'shop'),
    ).toBe('/jobs?state=running&project=shop');
    expect(
      projectTarget(
        { pathname: '/jobs', search: '?state=ended&project=shop' },
        undefined,
      ),
    ).toBe('/jobs?state=ended');
  });
});

function answering(status: number, body?: unknown) {
  const paths: string[] = [];
  const fetchImpl: typeof fetch = (input) => {
    paths.push(typeof input === 'string' ? input : '');
    return Promise.resolve(
      new Response(body === undefined ? null : JSON.stringify(body), {
        status,
      }),
    );
  };
  return { fetchImpl, paths };
}

describe('jobsLoader', () => {
  it('reads the jobs, sending the project and the state', async () => {
    const body = countsOf(someJobs);
    const { fetchImpl, paths } = answering(200, body);
    expect(
      await jobsLoader(fetchImpl)({ project: 'example-app', state: 'ended' }),
    ).toEqual(body);
    expect(paths).toEqual(['/api/jobs?project=example-app&state=ended']);
  });

  it('reads the resume time of a paused job', async () => {
    const body = countsOf([pausedJob]);
    const { fetchImpl } = answering(200, body);
    const view = await jobsLoader(fetchImpl)({
      project: undefined,
      state: undefined,
    });
    expect(view?.status === 'ok' ? view.jobs[0]?.pausedUntil : null).toBe(
      pausedJob.pausedUntil,
    );
  });

  it('sends neither for every project and every state', async () => {
    const { fetchImpl, paths } = answering(200, countsOf([]));
    await jobsLoader(fetchImpl)({ project: undefined, state: undefined });
    expect(paths).toEqual(['/api/jobs']);
  });

  it('reads an unreachable database', async () => {
    const { fetchImpl } = answering(503, {
      status: 'unreachable',
      refreshSeconds: 10,
    });
    expect(
      await jobsLoader(fetchImpl)({ project: undefined, state: undefined }),
    ).toEqual({ status: 'unreachable', refreshSeconds: 10 });
  });

  it.each(['succeeded', 'failed', 'cancelled'] as const)(
    'refuses counts with a missing, negative or fractional %s',
    async (key) => {
      const { [key]: _left, ...missing } = countsOf([]).counts;
      for (const counts of [
        missing,
        { ...countsOf([]).counts, [key]: -1 },
        { ...countsOf([]).counts, [key]: 1.5 },
      ]) {
        expect(
          await jobsLoader(
            answering(200, { ...countsOf([]), counts }).fetchImpl,
          )({
            project: undefined,
            state: undefined,
          }),
        ).toBeUndefined();
      }
    },
  );

  it.each([
    ['another status', answering(400, { error: 'Unknown state' }).fetchImpl],
    [
      'a malformed job',
      answering(200, {
        ...countsOf([]),
        jobs: [{ ...queuedJob, state: 'paused' }],
      }).fetchImpl,
    ],
    [
      'a malformed resume time',
      answering(200, {
        ...countsOf([]),
        jobs: [{ ...pausedJob, pausedUntil: 1 }],
      }).fetchImpl,
    ],
    [
      'malformed counts',
      answering(200, { ...countsOf([]), counts: { all: 1 } }).fetchImpl,
    ],
    ['no answer', () => Promise.reject(new TypeError('offline'))],
  ])('gives nothing on %s', async (_case, fetchImpl) => {
    expect(
      await jobsLoader(fetchImpl)({ project: undefined, state: undefined }),
    ).toBeUndefined();
  });
});

describe('stateOf', () => {
  it.each([
    ['state=queued', 'queued'],
    ['state=running', 'running'],
    ['state=ended', 'ended'],
    ['state=ended&state=queued', 'ended'],
    ['state=&state=queued', undefined],
    ['state=', undefined],
    ['state=Running', undefined],
    ['state=succeeded', undefined],
    ['state=all', undefined],
    ['', undefined],
  ])('reads %s as %s', (search, state) => {
    expect(stateOf(new URLSearchParams(search))).toBe(state);
  });
});

describe('jobsUrl', () => {
  it('encodes the project', () => {
    expect(jobsUrl({ project: 'a b', state: undefined })).toBe(
      '/api/jobs?project=a+b',
    );
  });
});

describe('the Jobs link', () => {
  it('comes after Sessions and before Runners, carrying only the project', () => {
    const links = sectionLinks('/jobs', 'example-app', false);
    const labels = links.map(({ label }) => label);
    expect(labels.slice(labels.indexOf('Sessions'))).toEqual([
      'Sessions',
      'Jobs',
      'Runners',
    ]);
    const jobs = links.find(({ label }) => label === 'Jobs');
    expect(jobs).toMatchObject({
      href: '/jobs?project=example-app',
      icon: 'jobs',
      current: true,
    });
  });

  it('opens under the welcome screen', () => {
    expect(opensUnderWelcome('/jobs')).toBe(true);
  });
});
