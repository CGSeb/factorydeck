import { mkdtemp, realpath, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { eq } from 'drizzle-orm';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { Database } from '../db/client.ts';
import {
  defaultGitHostToken,
  project as projectTable,
  rootRemote,
} from '../db/schema.ts';
import { fakeGitHostToken } from '../demo/fake-git-host.ts';
import {
  FAKE_SECRET_KEY,
  fakeCollectionInProcess,
} from '../demo/fake-git-host-token.ts';
import { defaultTokenStore } from '../team/default-git-host-token.ts';
import { gitHostTokenStore } from '../team/git-host-token.ts';
import { encryptSecret } from '../team/token-cipher.ts';
import { addProject, calls, github } from '../test/git-host.ts';
import { createTestDatabase } from '../test/postgres.ts';
import { type CollectOptions, collect } from './collect.ts';
import { collectionStatus, issueDetail } from './query.ts';

let db: Database;
let close: () => Promise<void>;
let work: string;

beforeEach(async () => {
  ({ db, close } = await createTestDatabase());
  work = await realpath(await mkdtemp(join(tmpdir(), 'factorydeck-default-')));
});

afterEach(async () => {
  await close();
  await rm(work, { recursive: true, force: true });
});

const KEY = Buffer.from(FAKE_SECRET_KEY, 'base64');
const DEFAULT_UNREADABLE = 'Default token cannot be decrypted: set it again';

async function remoteOf(slug: string): Promise<string> {
  const [row] = await db
    .select({ remote: projectTable.remote })
    .from(projectTable)
    .where(eq(projectTable.slug, slug));
  if (row === undefined) throw new Error(`No project ${slug}`);
  return row.remote;
}

async function addOnGitHubCom(
  name: string,
  { ownToken = false }: { ownToken?: boolean } = {},
): Promise<string> {
  const repository = `example-org/${name}`;
  const slug = await addProject(db, work, name, github({ repository }));
  const remote = `github.com/${repository}`;
  await db
    .update(rootRemote)
    .set({ remote })
    .where(eq(rootRemote.remote, await remoteOf(slug)));
  await db
    .update(projectTable)
    .set({ remote, gitHost: null, ...(!ownToken && { tokenCiphertext: null }) })
    .where(eq(projectTable.slug, slug));
  return slug;
}

async function setDefault(host: string, plaintext: string): Promise<void> {
  const tokenCiphertext = encryptSecret(
    KEY,
    { kind: 'default', host: host },
    plaintext,
  );
  await db
    .insert(defaultGitHostToken)
    .values({ host, tokenCiphertext })
    .onConflictDoUpdate({
      target: defaultGitHostToken.host,
      set: { tokenCiphertext },
    });
}

function collectAll(options: Partial<CollectOptions> = {}) {
  return collect(db, { ...fakeCollectionInProcess(), ...options });
}

function collectWhile(meanwhile: () => Promise<void>) {
  const fake = fakeCollectionInProcess();
  let pending: Promise<void> | undefined;
  const once = (): Promise<void> => (pending ??= meanwhile());
  return collectAll({
    runHostCli: async (call) => {
      await once();
      return fake.runHostCli(call);
    },
    readerCli: (target) => {
      const read = fake.readerCli(target);
      return async (args) => {
        await once();
        return read(args);
      };
    },
  });
}

async function status() {
  return collectionStatus(db, { manager: true });
}

describe('a collection with a default token', () => {
  it('collects a github.com project without its own token with the default token of github.com', async () => {
    const app = await addOnGitHubCom('app');
    await setDefault('github.com', fakeGitHostToken(app));

    expect(await collectAll()).toMatchObject({
      projects: 1,
      failures: [],
      missingTokens: [],
    });
    expect((await issueDetail(db, app, '1'))?.title).toBe('Issue 1');
    expect(await calls(app)).not.toEqual([]);
  });

  it('keeps the own token of a project, and gives no default token to a project on another host', async () => {
    const app = await addOnGitHubCom('app', { ownToken: true });
    const other = await addProject(db, work, 'other', github());
    await db
      .update(projectTable)
      .set({ tokenCiphertext: null })
      .where(eq(projectTable.slug, other));
    await setDefault('github.com', join(work, 'no-such-token'));
    await setDefault('gitlab.com', fakeGitHostToken(other));

    const result = await collectAll();

    expect(result).toMatchObject({ projects: 1, failures: [] });
    expect(result.missingTokens).toEqual([{ project: other, name: 'other' }]);
    expect((await issueDetail(db, app, '1'))?.title).toBe('Issue 1');
    expect(await calls(other)).toEqual([]);
  });

  it('falls back on the default token once its own token is removed', async () => {
    const app = await addOnGitHubCom('app', { ownToken: true });
    await setDefault('github.com', fakeGitHostToken(app));
    const [row] = await db
      .select({ id: projectTable.id })
      .from(projectTable)
      .where(eq(projectTable.slug, app));
    await gitHostTokenStore(db).forget(row?.id ?? 0);

    expect(await status()).toMatchObject({ missingTokens: [] });
    expect(await collectAll()).toMatchObject({ projects: 1, failures: [] });
  });

  it('says a default token cannot be decrypted, and keeps the message of an own token', async () => {
    const app = await addOnGitHubCom('app');
    const api = await addOnGitHubCom('api', { ownToken: true });
    await db
      .update(projectTable)
      .set({ tokenCiphertext: 'v1:broken' })
      .where(eq(projectTable.slug, api));
    await db
      .insert(defaultGitHostToken)
      .values({ host: 'github.com', tokenCiphertext: 'v1:broken' });

    await collectAll();

    expect((await status()).failures).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ project: app, reason: DEFAULT_UNREADABLE }),
        expect.objectContaining({
          project: api,
          reason: 'Token cannot be decrypted: set it again',
        }),
      ]),
    );
  });

  it('reads the default token when each project starts: one stored during the run serves the projects collected after', async () => {
    const api = await addOnGitHubCom('api', { ownToken: true });
    const app = await addOnGitHubCom('app');

    const result = await collectWhile(() =>
      setDefault('github.com', fakeGitHostToken(app)),
    );

    expect(result).toMatchObject({
      projects: 2,
      failures: [],
      missingTokens: [],
    });
    expect((await issueDetail(db, api, '1'))?.title).toBe('Issue 1');
    expect((await issueDetail(db, app, '1'))?.title).toBe('Issue 1');
  });

  it('stores no failure when the default token it used is removed during the run', async () => {
    const app = await addOnGitHubCom('app');
    await setDefault('github.com', join(work, 'no-such-token'));

    const result = await collectWhile(() =>
      defaultTokenStore(db).forget('github.com'),
    );

    expect(result.failures).toMatchObject([{ project: app }]);
    expect(await status()).toMatchObject({
      failures: [],
      missingTokens: [{ project: app, name: 'app' }],
    });
  });

  it('still stores the failure of a default token replaced during the run', async () => {
    const app = await addOnGitHubCom('app');
    await setDefault('github.com', join(work, 'no-such-token'));

    await collectWhile(() =>
      setDefault('github.com', join(work, 'another-token')),
    );

    expect(await status()).toMatchObject({
      failures: [{ project: app, reason: 'Bad token' }],
    });
  });
});

describe('the no-token line of the collection status', () => {
  it('lists a github.com project only while no default token of github.com is stored', async () => {
    const app = await addOnGitHubCom('app');
    const other = await addProject(db, work, 'other', github());
    await db
      .update(projectTable)
      .set({ tokenCiphertext: null })
      .where(eq(projectTable.slug, other));
    const both = [
      { project: app, name: 'app' },
      { project: other, name: 'other' },
    ];
    expect((await status()).missingTokens).toEqual(both);

    await setDefault('github.com', fakeGitHostToken(app));
    await setDefault('gitlab.com', fakeGitHostToken(other));
    expect((await status()).missingTokens).toEqual([
      { project: other, name: 'other' },
    ]);

    await defaultTokenStore(db).forget('github.com');
    expect((await status()).missingTokens).toEqual(both);
  });
});
