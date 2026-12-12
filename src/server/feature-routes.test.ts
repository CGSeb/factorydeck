import { describe, expect, it } from 'vitest';
import {
  type FeatureDetail,
  type FeatureList,
  type FeatureQuery,
  INVALID_VERSION,
  issueNumber,
} from '../features/types.ts';
import {
  unusedGitHost,
  unusedProjects,
  unusedRoles,
  unusedSkills,
  unusedStats,
  signedInAuth,
} from '../test/skill-source.ts';
import { type OverviewSource, createApp } from './app.ts';
import type { FeatureSource } from './feature-routes.ts';
import type { SessionSource } from './session-routes.ts';

const up = (): Promise<boolean> => Promise.resolve(true);
const down = (): Promise<boolean> => Promise.resolve(false);

const overview: OverviewSource = {
  load: () => Promise.reject(new Error('Not used')),
  refreshSeconds: 10,
};

const sessions: SessionSource = {
  list: () => Promise.reject(new Error('Not used')),
  detail: () => Promise.reject(new Error('Not used')),
};

const list: FeatureList = {
  rows: [],
  noWorkItem: null,
  totals: {
    sessions: 0,
    apiCalls: 0,
    tokens: 0,
    tokenCounts: { input: 0, cacheWrite: 0, cacheRead: 0, output: 0 },
    costUsd: 0,
    unknownPriceCalls: 0,
  },
  merged: {
    issues: 0,
    costPerIssueUsd: null,
    tokensPerIssue: null,
    withoutPerson: null,
    unknownPriceCalls: 0,
  },
  projects: [{ project: '/work/app', name: 'app' }],
  bugTickets: true,
  kinds: { feature: 0, bug: 0 },
  milestones: [],
};

const feature: FeatureDetail = {
  project: '/work/app',
  projectName: 'app',
  number: 7,
  reference: '7',
  issue: { status: 'not-collected' },
  job: null,
  jobs: [],
  stagePeriods: [],
  kind: null,
  milestone: null,
  assignees: [],
  blockedBy: [],
  ignoredLabels: [],
  fix: null,
  version: null,
  detail: null,
  roles: [],
  orchestration: null,
  sessions: [],
  threads: [],
  frictions: 0,
  allTime: { sessions: 0, lastAt: null },
};

const queries: unknown[] = [];
const features: FeatureSource = {
  list: (query: FeatureQuery) => {
    queries.push(query);
    return Promise.resolve(list);
  },
  detail: (key, query) => {
    queries.push({ key, query });
    if (query.version !== undefined && query.version > 2) {
      return Promise.resolve(INVALID_VERSION);
    }
    return Promise.resolve(key.reference === '7' ? feature : undefined);
  },
  bugs: () => Promise.reject(new Error('Not used')),
};

function app(checkDatabase = up) {
  return createApp({
    checkDatabase,
    uiDir: '/nonexistent/factorydeck-ui',
    overview,
    sessions,
    skills: unusedSkills,
    roles: unusedRoles,
    features,
    projects: unusedProjects,
    gitHost: unusedGitHost,
    auth: signedInAuth,
    stats: unusedStats,
  });
}

describe('GET /api/features', () => {
  it('answers the issues of the period and project', async () => {
    const response = await app().request(
      '/api/features?period=30d&tz=UTC&project=%2Fwork%2Fapp',
    );
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      status: 'ok',
      refreshSeconds: 10,
      list,
    });
    expect(queries.at(-1)).toEqual({
      period: '30d',
      timeZone: 'UTC',
      project: '/work/app',
    });
  });

  it('answers 400 for an invalid query', async () => {
    expect((await app().request('/api/features?period=1y&tz=UTC')).status).toBe(
      400,
    );
  });

  it('passes a kind of feature, bug or not-bug to the list', async () => {
    for (const kind of ['feature', 'bug', 'not-bug']) {
      const response = await app().request(
        `/api/features?period=7d&tz=UTC&kind=${kind}`,
      );
      expect(response.status).toBe(200);
      expect(queries.at(-1)).toEqual({ period: '7d', timeZone: 'UTC', kind });
    }
  });

  it('keeps the first of a repeated kind', async () => {
    const response = await app().request(
      '/api/features?period=7d&tz=UTC&kind=bug&kind=feature',
    );
    expect(response.status).toBe(200);
    expect(queries.at(-1)).toMatchObject({ kind: 'bug' });
  });

  it('answers 400 for another kind', async () => {
    for (const kind of [
      '',
      'Bug',
      'bugs',
      'all',
      ' bug',
      'Not-bug',
      'notbug',
    ]) {
      const response = await app().request(
        `/api/features?period=7d&tz=UTC&kind=${encodeURIComponent(kind)}`,
      );
      expect(response.status).toBe(400);
      expect(await response.json()).toEqual({
        error: 'Expected kind to be feature, bug or not-bug',
      });
    }
  });

  it('answers 503 unreachable when the database does not answer', async () => {
    const response = await app(down).request('/api/features?period=7d&tz=UTC');
    expect(response.status).toBe(503);
  });
});

describe('GET /api/features/:number', () => {
  it('answers one issue of a project', async () => {
    const response = await app().request(
      '/api/features/7?period=all&tz=UTC&project=%2Fwork%2Fapp',
    );
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ status: 'ok', feature });
    expect(queries.at(-1)).toEqual({
      key: { project: '/work/app', reference: '7' },
      query: { period: 'all', timeZone: 'UTC', project: '/work/app' },
    });
  });

  it('answers 404 not-found for an unknown issue', async () => {
    const response = await app().request(
      '/api/features/8?period=all&tz=UTC&project=%2Fwork%2Fapp',
    );
    expect(response.status).toBe(404);
    expect(await response.json()).toEqual({
      status: 'not-found',
      refreshSeconds: 10,
    });
  });

  it('reads a key reference as it is', async () => {
    const before = queries.length;
    const response = await app().request(
      '/api/features/ENG-123?period=all&tz=UTC&project=%2Fwork%2Fapp',
    );
    expect(response.status).toBe(404);
    expect(queries.slice(before)).toMatchObject([
      {
        key: { project: '/work/app', reference: 'ENG-123' },
        query: { period: 'all', project: '/work/app' },
      },
    ]);
  });

  it('answers 400 without a project or with a value that is not a reference', async () => {
    for (const issue of [
      '0',
      '7a',
      '012',
      'eng-12',
      '%2312',
      '%2012',
      '12%20',
      '2147483648',
    ]) {
      const response = await app().request(
        `/api/features/${issue}?period=all&tz=UTC&project=%2Fwork%2Fapp`,
      );
      expect(response.status).toBe(400);
      expect(await response.json()).toEqual({
        error: 'Expected an issue number, period, tz and project',
      });
    }
    expect(
      (await app().request('/api/features/7?period=all&tz=UTC')).status,
    ).toBe(400);
  });
});

describe('GET /api/features/:number with a version', () => {
  const path = '/api/features/7?period=all&tz=UTC&project=%2Fwork%2Fapp';

  it('passes the version to the detail, and none without it', async () => {
    expect((await app().request(`${path}&version=2`)).status).toBe(200);
    expect(queries.at(-1)).toMatchObject({ query: { version: 2 } });
    expect((await app().request(path)).status).toBe(200);
    expect(queries.at(-1)).toMatchObject({ query: { version: undefined } });
  });

  it('answers 400 invalid-version for a value that is not a whole number from 1', async () => {
    for (const version of ['', '0', '-1', '1.5', 'two', '2a']) {
      const response = await app().request(
        `${path}&version=${encodeURIComponent(version)}`,
      );
      expect(response.status).toBe(400);
      expect(await response.json()).toMatchObject({
        status: 'invalid-version',
      });
    }
  });

  it('answers 404 not-found for an unknown issue, with a version', async () => {
    const response = await app().request(
      '/api/features/8?period=all&tz=UTC&project=%2Fwork%2Fapp&version=1',
    );
    expect(response.status).toBe(404);
    expect(await response.json()).toEqual({
      status: 'not-found',
      refreshSeconds: 10,
    });
  });

  it('answers 400 invalid-version for a version the issue does not have', async () => {
    const response = await app().request(`${path}&version=3`);
    expect(response.status).toBe(400);
    expect(await response.json()).toMatchObject({
      status: 'invalid-version',
      refreshSeconds: 10,
    });
  });
});

describe('issueNumber', () => {
  it('reads a positive whole number only', () => {
    expect(issueNumber('31')).toBe(31);
    for (const value of ['', '0', '-1', '1.5', '1e3', '99999999999999999999']) {
      expect(issueNumber(value)).toBeUndefined();
    }
  });
});
