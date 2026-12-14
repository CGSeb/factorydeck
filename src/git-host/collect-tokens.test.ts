import { mkdtemp, realpath, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { eq } from 'drizzle-orm';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { Database } from '../db/client.ts';
import { gitHostIssue, project as projectTable } from '../db/schema.ts';
import { fakeGitHostToken } from '../demo/fake-git-host.ts';
import {
  FAKE_SECRET_KEY,
  fakeCollection,
  fakeCollectionInProcess,
} from '../demo/fake-git-host-token.ts';
import { secretKey, encryptSecret } from '../team/token-cipher.ts';
import {
  T1,
  addProject,
  calls,
  cliCalls,
  github,
  SPAWNED_CLI_TIMEOUT_MS,
} from '../test/git-host.ts';
import { createTestDatabase } from '../test/postgres.ts';
import {
  type CollectOptions,
  collect,
  collectSummary,
  missingTokenLines,
} from './collect.ts';
import { collectionStatus, issueDetail } from './query.ts';

let db: Database;
let close: () => Promise<void>;
let work: string;

beforeEach(async () => {
  ({ db, close } = await createTestDatabase());
  work = await realpath(await mkdtemp(join(tmpdir(), 'factorydeck-tokens-')));
});

afterEach(async () => {
  await close();
  await rm(work, { recursive: true, force: true });
});

const SERVER_ENV = {
  PATH: process.env['PATH'] ?? '/usr/bin:/bin',
  HTTPS_PROXY: 'http://proxy.example.test:3128',
  HOME: '/home/server',
  GH_TOKEN: 'server-gh-token',
  GITHUB_TOKEN: 'server-github-token',
  GITLAB_TOKEN: 'server-gitlab-token',
  GH_CONFIG_DIR: '/home/server/.config/gh',
  DATABASE_URL: 'postgres://server',
  FACTORYDECK_SECRET_KEY: 'server-key',
};

function collectAll(options: Partial<CollectOptions> = {}) {
  return collect(db, { ...fakeCollectionInProcess(), ...options });
}

async function collectSpawned() {
  const fake = await fakeCollection();
  return collect(db, {
    ...fake,
    hostCli: { ...fake.hostCli, serverEnv: SERVER_ENV },
  });
}

function gitlab() {
  return {
    host: 'gitlab' as const,
    repository: 'example-group/example-api',
    issues: [
      {
        iid: 7,
        project_id: 1,
        title: 'Add refunds',
        state: 'opened',
        labels: [],
        web_url: 'https://gitlab.com/example-group/example-api/-/issues/7',
        created_at: T1,
        closed_at: null,
        updated_at: T1,
      },
    ],
    requests: [],
  };
}

async function remoteOf(slug: string): Promise<string> {
  const [row] = await db
    .select({ remote: projectTable.remote })
    .from(projectTable)
    .where(eq(projectTable.slug, slug));
  return row?.remote ?? '';
}

async function setToken(slug: string, token: string): Promise<void> {
  const [row] = await db
    .select({ id: projectTable.id })
    .from(projectTable)
    .where(eq(projectTable.slug, slug));
  await db
    .update(projectTable)
    .set({
      tokenCiphertext: encryptSecret(
        Buffer.from(FAKE_SECRET_KEY, 'base64'),
        { kind: 'project', projectId: row?.id ?? 0 },
        token,
      ),
    })
    .where(eq(projectTable.slug, slug));
}

async function dropToken(slug: string): Promise<void> {
  await db
    .update(projectTable)
    .set({ tokenCiphertext: null })
    .where(eq(projectTable.slug, slug));
}

describe('collection with each project token', () => {
  it(
    'collects two projects, each with its own token, in a clean environment',
    async () => {
      const app = await addProject(db, work, 'app', github());
      const api = await addProject(db, work, 'api', gitlab());

      expect(await collectSpawned()).toMatchObject({
        projects: 2,
        failures: [],
        missingTokens: [],
      });
      expect((await issueDetail(db, app, '1'))?.title).toBe('Issue 1');
      expect((await issueDetail(db, api, '7'))?.title).toBe('Add refunds');

      const ghCalls = await cliCalls(app);
      const glabCalls = await cliCalls(api);
      expect(ghCalls.length).toBeGreaterThan(0);
      expect(glabCalls.length).toBeGreaterThan(0);
      expect(new Set(ghCalls.map((call) => call.token))).toEqual(
        new Set([fakeGitHostToken(app)]),
      );
      expect(new Set(glabCalls.map((call) => call.token))).toEqual(
        new Set([fakeGitHostToken(api)]),
      );
      for (const call of [...ghCalls, ...glabCalls]) {
        expect(call.env).toContain('PATH');
        expect(call.env).toContain('HTTPS_PROXY');
        expect(call.env).toContain('GH_PROMPT_DISABLED');
        for (const name of [
          'HOME',
          'GITHUB_TOKEN',
          'DATABASE_URL',
          'FACTORYDECK_SECRET_KEY',
        ]) {
          expect(call.env).not.toContain(name);
        }
      }
      for (const call of ghCalls) {
        expect(call.env).toEqual(
          expect.arrayContaining([
            'GH_TOKEN',
            'GH_ENTERPRISE_TOKEN',
            'GH_CONFIG_DIR',
          ]),
        );
        expect(call.env).not.toContain('GITLAB_TOKEN');
      }
      const apiHost = (await remoteOf(api)).split('/')[0] ?? '';
      for (const call of glabCalls) {
        expect(call.env).toEqual(
          expect.arrayContaining([
            'GITLAB_TOKEN',
            'GITLAB_HOST',
            'GLAB_CONFIG_DIR',
          ]),
        );
        expect(call.env).not.toContain('GH_TOKEN');
        expect(call.args.slice(0, 3)).toEqual(['api', '--hostname', apiHost]);
      }
      const appHost = (await remoteOf(app)).split('/')[0] ?? '';
      for (const call of ghCalls.filter((entry) => entry.args[0] === 'api')) {
        expect(call.args.slice(0, 3)).toEqual(['api', '--hostname', appHost]);
      }
    },
    SPAWNED_CLI_TIMEOUT_MS,
  );

  it('skips a project without a token, keeps its data frozen and names it', async () => {
    const app = await addProject(db, work, 'app', github());
    const api = await addProject(db, work, 'api', gitlab());
    await collectAll();
    const before = await db.select().from(gitHostIssue);
    await dropToken(app);
    const callCount = (await calls(app)).length;

    const result = await collectAll();

    expect(result).toMatchObject({ projects: 1, failures: [] });
    expect(result.missingTokens).toEqual([{ project: app, name: 'app' }]);
    expect(missingTokenLines(result)).toEqual(['No git host token for app']);
    expect(await calls(app)).toHaveLength(callCount);
    expect((await issueDetail(db, app, '1'))?.title).toBe('Issue 1');
    expect(
      (await db.select().from(gitHostIssue)).filter(
        (row) => row.remote === before[0]?.remote,
      ).length,
    ).toBeGreaterThan(0);
    expect((await issueDetail(db, api, '7'))?.title).toBe('Add refunds');
  });

  it('fails only the project whose token is refused', async () => {
    const app = await addProject(db, work, 'app', github());
    const api = await addProject(db, work, 'api', gitlab());
    await setToken(app, join(work, 'no-such-token'));

    const result = await collectAll();

    expect(collectSummary(result)).toEqual([
      'Collected 1 projects: 1 issues and 0 pull or merge requests updated.',
      'Could not read GitHub for app: Bad token.',
    ]);
    expect((await issueDetail(db, api, '7'))?.title).toBe('Add refunds');
    expect(await calls(app)).toEqual([]);
  });

  it('gives one failure line per project with a token when the secret key is missing', async () => {
    const app = await addProject(db, work, 'app', github());
    const api = await addProject(db, work, 'api', gitlab());
    const lib = await addProject(db, work, 'lib', github());
    await dropToken(lib);

    const result = await collectAll({ secretKey: secretKey(undefined) });

    expect(collectSummary(result).slice(1)).toEqual([
      'Could not read GitLab for api: No secret key: set FACTORYDECK_SECRET_KEY.',
      'Could not read GitHub for app: No secret key: set FACTORYDECK_SECRET_KEY.',
    ]);
    expect(result.missingTokens).toEqual([{ project: lib, name: 'lib' }]);
    expect(await calls(app)).toEqual([]);
    expect(await calls(api)).toEqual([]);
  });
});

describe('a token on an unknown git host', () => {
  it('fails the project with Unknown git host, not the no-token line', async () => {
    const app = await addProject(db, work, 'app', github());
    const api = await addProject(db, work, 'api', gitlab());
    await db
      .update(projectTable)
      .set({ gitHost: null })
      .where(eq(projectTable.slug, app));

    const result = await collectAll();

    expect(collectSummary(result)).toEqual([
      'Collected 1 projects: 1 issues and 0 pull or merge requests updated.',
      'Could not read the git host for app: Unknown git host.',
    ]);
    expect(result.missingTokens).toEqual([]);
    expect(await calls(app)).toEqual([]);
    expect((await issueDetail(db, api, '7'))?.title).toBe('Add refunds');
    expect(await collectionStatus(db, { manager: true })).toMatchObject({
      failures: [{ project: app, gitHost: null, reason: 'Unknown git host' }],
      missingTokens: [],
    });
  });
});

describe('collection status', () => {
  it('lists the projects without a token to a manager only, after the failures, by name', async () => {
    const zeta = await addProject(db, work, 'zeta', github());
    const alpha = await addProject(db, work, 'alpha', github());
    const failed = await addProject(db, work, 'failed', github());
    await addProject(db, work, 'ok', github());
    await dropToken(zeta);
    await dropToken(alpha);
    await collectAll();
    await setToken(failed, join(work, 'no-such-token'));
    await collectAll();
    await dropToken(failed);

    expect(await collectionStatus(db, { manager: true })).toMatchObject({
      failures: [{ project: failed, reason: 'Bad token' }],
      missingTokens: [
        { project: alpha, name: 'alpha' },
        { project: zeta, name: 'zeta' },
      ],
    });
    expect(
      (await collectionStatus(db, { manager: false })).missingTokens,
    ).toEqual([]);
  });
});
