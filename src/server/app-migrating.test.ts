import { describe, expect, it } from 'vitest';
import {
  signedInAuth,
  unusedFeatures,
  unusedGitHost,
  unusedProjects,
  unusedRoles,
  unusedSkills,
  unusedStats,
} from '../test/skill-source.ts';
import { type AppOptions, createApp } from './app.ts';
import type { DatabaseCheck } from './health.ts';

const up: DatabaseCheck = () => Promise.resolve(true);
const down: DatabaseCheck = () => Promise.resolve(false);
const silent: DatabaseCheck = () => new Promise(() => undefined);

function app(
  checkDatabase: DatabaseCheck,
  schemaReady: () => boolean,
  refreshes: string[] = [],
) {
  const options: AppOptions = {
    checkDatabase,
    schemaReady,
    uiDir: '/missing-ui',
    overview: {
      load: () => Promise.reject(new Error('Not used')),
      sessionsFolder: '/logs',
      refreshSeconds: 10,
      updatedAt: () => undefined,
    },
    sessions: {
      list: () => Promise.reject(new Error('Not used')),
      detail: () => Promise.reject(new Error('Not used')),
    },
    skills: unusedSkills,
    roles: unusedRoles,
    features: unusedFeatures,
    projects: unusedProjects,
    gitHost: {
      status: unusedGitHost.status,
      refresh: () => {
        refreshes.push('refresh');
        return Promise.resolve();
      },
    },
    stats: unusedStats,
    auth: { ...signedInAuth, needed: () => Promise.resolve(true) },
  };
  return createApp(options);
}

const unreachable = { status: 'unreachable', refreshSeconds: 10 };

describe('while the start-up migrations are pending', () => {
  it('answers 503 migrating on /api/health when the database answers', async () => {
    const response = await app(up, () => false).request('/api/health');
    expect(response.status).toBe(503);
    expect(await response.json()).toEqual({
      status: 'degraded',
      database: 'migrating',
    });
  });

  it('answers 503 unreachable on /api/health when the database does not answer', async () => {
    const response = await app(down, () => false).request('/api/health');
    expect(response.status).toBe(503);
    expect(await response.json()).toEqual({
      status: 'degraded',
      database: 'unreachable',
    });
  });

  it.each([
    ['GET', '/api/auth/state'],
    ['GET', '/api/overview?period=all&tz=UTC'],
    ['GET', '/api/sessions?period=all&tz=UTC'],
    ['GET', '/api/git-host'],
    ['POST', '/api/git-host/refresh'],
  ])(
    'answers %s %s with 503 unreachable at once, without querying',
    async (method, path) => {
      const refreshes: string[] = [];
      const response = await app(silent, () => false, refreshes).request(path, {
        method,
      });
      expect(response.status).toBe(503);
      expect(await response.json()).toEqual(unreachable);
      expect(refreshes).toEqual([]);
    },
  );
});

describe('once the migrations are applied', () => {
  it('answers /api/health and /api/auth/state as before', async () => {
    let ready = false;
    const server = app(up, () => ready);
    expect((await server.request('/api/auth/state')).status).toBe(503);
    ready = true;
    const health = await server.request('/api/health');
    expect(health.status).toBe(200);
    expect(await health.json()).toEqual({ status: 'ok', database: 'ok' });
    const state = await server.request('/api/auth/state');
    expect(state.status).toBe(200);
    expect(await state.json()).toEqual({ setup: true });
  });
});
