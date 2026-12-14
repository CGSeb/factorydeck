import { mkdtemp, realpath, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { eq } from 'drizzle-orm';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { Database } from '../db/client.ts';
import {
  defaultGitHostToken,
  githubAppRepository,
  project as projectTable,
  rootRemote,
} from '../db/schema.ts';
import { fakeGitHostToken } from '../demo/fake-git-host.ts';
import {
  FAKE_SECRET_KEY,
  fakeCollectionInProcess,
} from '../demo/fake-git-host-token.ts';
import { githubRequest } from '../github-app/api.ts';
import {
  type GithubAppTokens,
  githubAppTokens,
} from '../github-app/service.ts';
import { removeApp } from '../github-app/store.ts';
import { defaultTokenStore } from '../team/default-git-host-token.ts';
import { secretKey, encryptSecret } from '../team/token-cipher.ts';
import {
  deleteOf,
  labelsOf,
  recorder,
  twoMerged,
} from '../test/flow-labels.ts';
import {
  type FakeGithubApi,
  accessTokenAnswer,
  fakeGithubApi,
  installationAnswer,
  storeApp,
} from '../test/github-app.ts';
import { addProject, calls, remoteOfRoot } from '../test/git-host.ts';
import { createTestDatabase } from '../test/postgres.ts';
import { type CollectOptions, collect } from './collect.ts';
import type { IssueCliFactory } from './issue-cli.ts';
import { collectionStatus } from './query.ts';

const KEY = Buffer.from(FAKE_SECRET_KEY, 'base64');
const REMOTE = 'github.com/example-org/example-app';
const LOOKUP = '/repos/example-org/example-app/installation';
const MINT = '/app/installations/12/access_tokens';
const NOW = new Date('2026-03-12T10:00:00.000Z');

let db: Database;
let close: () => Promise<void>;
let work: string;
let api: FakeGithubApi;
let app: GithubAppTokens;

beforeEach(async () => {
  ({ db, close } = await createTestDatabase());
  work = await realpath(await mkdtemp(join(tmpdir(), 'factorydeck-app-')));
  api = fakeGithubApi();
  app = githubAppTokens({
    secretKey: secretKey(FAKE_SECRET_KEY),
    request: githubRequest({
      base: 'https://api.github.test',
      transport: api.transport,
    }),
    now: () => NOW,
  });
});

afterEach(async () => {
  await close();
  await rm(work, { recursive: true, force: true });
});

async function onGitHubCom(
  values: Parameters<typeof addProject>[3] = twoMerged(),
): Promise<string> {
  const slug = await addProject(db, work, 'app', values);
  await db
    .update(rootRemote)
    .set({ remote: REMOTE })
    .where(eq(rootRemote.remote, await remoteOfRoot(db, slug)));
  await db
    .update(projectTable)
    .set({ remote: REMOTE, gitHost: null, tokenCiphertext: null })
    .where(eq(projectTable.slug, slug));
  await storeApp(db, { key: KEY });
  return slug;
}

function installedWith(token: string): void {
  api.answer('GET', LOOKUP, installationAnswer(12));
  api.answer('POST', MINT, accessTokenAnswer(token, '2026-03-12T11:00:00Z'));
}

function collectAll(options: Partial<CollectOptions> = {}) {
  return collect(db, {
    ...fakeCollectionInProcess(),
    githubApp: app,
    now: () => NOW,
    ...options,
  });
}

function atFirstCall(
  cliOf: IssueCliFactory,
  meanwhile: () => Promise<unknown>,
): IssueCliFactory {
  return (target) => {
    const cli = cliOf(target);
    let done: Promise<unknown> | undefined;
    return async (args, timeoutMs) => {
      done ??= meanwhile();
      await done;
      return cli(args, timeoutMs);
    };
  };
}

async function status() {
  return collectionStatus(db, { manager: true });
}

describe('a collection with the GitHub App', () => {
  it('collects a github.com project without a token with an installation token, and stores the lookup', async () => {
    const slug = await onGitHubCom();
    installedWith(fakeGitHostToken(slug));

    expect(await collectAll()).toMatchObject({
      projects: 1,
      failures: [],
      missingTokens: [],
    });
    expect(await calls(slug)).not.toEqual([]);
    expect(await db.select().from(githubAppRepository)).toEqual([
      { remote: REMOTE, installationId: 12, checkedAt: NOW },
    ]);
  });

  it('lists the project without a token when the app is not installed and no default token is stored', async () => {
    const slug = await onGitHubCom();
    api.answer('GET', LOOKUP, { status: 404, body: {} });

    const result = await collectAll();

    expect(result.missingTokens).toEqual([{ project: slug, name: 'app' }]);
    expect(await status()).toMatchObject({
      failures: [],
      missingTokens: [{ project: slug, name: 'app' }],
    });
  });

  it('fails the project with the message of the app', async () => {
    const slug = await onGitHubCom();
    api.answer('GET', LOOKUP, { status: 403, body: {} });

    const result = await collectAll();

    expect(result.failures).toMatchObject([
      { project: slug, reason: 'GitHub App cannot read this repository' },
    ]);
    expect(await status()).toMatchObject({
      failures: [
        { project: slug, reason: 'GitHub App cannot read this repository' },
      ],
      missingTokens: [],
    });
  });

  it('stores no failure when the app is removed during the run', async () => {
    const slug = await onGitHubCom();
    installedWith(join(work, 'no-such-token'));
    const fake = fakeCollectionInProcess();
    let removed: Promise<void> | undefined;

    const result = await collectAll({
      runHostCli: async (call) => {
        removed ??= removeApp(db);
        await removed;
        return fake.runHostCli(call);
      },
    });

    expect(result.failures).toMatchObject([{ project: slug }]);
    expect(await status()).toMatchObject({
      failures: [],
      missingTokens: [{ project: slug, name: 'app' }],
    });
  });

  it('stores no failure when the default token it fell back to is removed during the run', async () => {
    const slug = await onGitHubCom();
    api.answer('GET', LOOKUP, installationAnswer(12));
    api.answer('POST', MINT, { status: 404, body: {} });
    await db.insert(defaultGitHostToken).values({
      host: 'github.com',
      tokenCiphertext: encryptSecret(
        KEY,
        { kind: 'default', host: 'github.com' },
        join(work, 'no-such-token'),
      ),
    });
    const fake = fakeCollectionInProcess();
    let removed: Promise<void> | undefined;

    const result = await collectAll({
      runHostCli: async (call) => {
        removed ??= defaultTokenStore(db).forget('github.com');
        await removed;
        return fake.runHostCli(call);
      },
    });

    expect(api.calls.map(({ method }) => method)).toEqual([
      'GET',
      'POST',
      'GET',
      'POST',
    ]);
    expect(result.failures).toMatchObject([{ project: slug }]);
    expect(await status()).toMatchObject({ failures: [] });
  });

  it('stops the flow label cleanup when the app is removed during the run', async () => {
    const slug = await onGitHubCom();
    installedWith(fakeGitHostToken(slug));
    const { calls: removals, issueCli } = recorder();

    const result = await collectAll({
      issueCli: atFirstCall(issueCli, () => removeApp(db)),
    });

    expect(result).toMatchObject({ projects: 1, failures: [] });
    expect(removals).toEqual([deleteOf(2)]);
    expect(await labelsOf(db, slug, 2)).toEqual(['spec', 'agent:review']);
  });

  it('cleans the flow labels with the installation token while the app stays', async () => {
    const slug = await onGitHubCom();
    installedWith(fakeGitHostToken(slug));
    const { calls: removals, issueCli } = recorder();

    await collectAll({ issueCli });

    expect(removals).toHaveLength(2);
    expect(await labelsOf(db, slug, 1)).toEqual(['spec']);
  });
});
