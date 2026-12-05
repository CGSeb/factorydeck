import { describe, expect, it } from 'vitest';
import type { JobQuery } from '../stats/jobs.ts';
import type { JobStats } from '../stats/types.ts';
import {
  unusedFeatures,
  unusedGitHost,
  unusedProjects,
  unusedRoles,
  unusedSkills,
  unusedStats,
  signedInAuth,
} from '../test/skill-source.ts';
import { createApp } from './app.ts';

const jobs: JobStats = {
  current: { succeeded: 3, failed: 1, cancelled: 0, durationsMs: [60_000] },
  delivered: { current: { jobs: 2, merged: 1 } },
  oneRun: { current: { jobs: 3, single: 2 } },
  runners: [{ name: 'box', runs: 4, busyMs: 60_000, failed: 1, peak: 1 }],
  queueTime: { value: 30_000, p90: 45_000, n: 4 },
  tokensPerRun: { value: null, total: 0, n: 0 },
  causes: [{ cause: 'Agent', count: 1 }],
  kinds: [
    {
      kind: 'build',
      counts: { succeeded: 3, failed: 1, cancelled: 0, durationsMs: [60_000] },
      medianWaitMs: 30_000,
      waitRuns: 4,
      medianTokens: null,
      tokenRuns: 0,
    },
  ],
  unit: 'day',
  buckets: [{ start: '2026-03-18', finished: 3, failed: 1, cancelled: 0 }],
};

function app(up = true) {
  const queries: JobQuery[] = [];
  const created = createApp({
    checkDatabase: () => Promise.resolve(up),
    uiDir: '/nonexistent/factorydeck-ui',
    overview: {
      load: () => Promise.reject(new Error('Not used')),
      refreshSeconds: 10,
    },
    sessions: {
      list: () => Promise.reject(new Error('Not used')),
      detail: () => Promise.reject(new Error('Not used')),
    },
    skills: unusedSkills,
    roles: unusedRoles,
    features: unusedFeatures,
    projects: unusedProjects,
    gitHost: unusedGitHost,
    auth: signedInAuth,
    stats: {
      ...unusedStats,
      jobs: (query) => {
        queries.push(query);
        return Promise.resolve(jobs);
      },
    },
  });
  return { app: created, queries };
}

describe('/api/stats/jobs', () => {
  it('answers the job figures of the period and project', async () => {
    const { app: server, queries } = app();
    const response = await server.request(
      '/api/stats/jobs?period=7d&tz=Europe/Paris&project=%2Fwork%2Fapp',
    );
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      status: 'ok',
      refreshSeconds: 10,
      jobs,
    });
    expect(queries).toEqual([
      { period: '7d', timeZone: 'Europe/Paris', project: '/work/app' },
    ]);
  });

  it.each([
    '/api/stats/jobs?tz=UTC',
    '/api/stats/jobs?period=year&tz=UTC',
    '/api/stats/jobs?period=7d',
    '/api/stats/jobs?period=7d&tz=Mars/Base',
  ])('refuses %s', async (url) => {
    const response = await app().app.request(url);
    expect(response.status).toBe(400);
  });

  it('reads every project without a project parameter', async () => {
    const { app: server, queries } = app();
    await server.request('/api/stats/jobs?period=all&tz=UTC');
    expect(queries).toEqual([
      { period: 'all', timeZone: 'UTC', project: undefined },
    ]);
  });

  it('answers unreachable when the database is down', async () => {
    const response = await app(false).app.request(
      '/api/stats/jobs?period=all&tz=UTC',
    );
    expect(response.status).toBe(503);
    expect(await response.json()).toEqual({
      status: 'unreachable',
      refreshSeconds: 10,
    });
  });
});
