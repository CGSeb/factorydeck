import { mkdtemp, realpath, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { eq } from 'drizzle-orm';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { Database } from '../db/client.ts';
import { project as projectTable } from '../db/schema.ts';
import {
  FAKE_SECRET_KEY,
  fakeCollection,
  fakeCollectionInProcess,
} from '../demo/fake-git-host-token.ts';
import { gitHostTokenStore } from '../team/git-host-token.ts';
import { hostCliRunner } from '../team/host-cli.ts';
import { encryptSecret } from '../team/token-cipher.ts';
import {
  addProject,
  github,
  SPAWNED_CLI_TIMEOUT_MS,
} from '../test/git-host.ts';
import { createTestDatabase } from '../test/postgres.ts';
import { collect } from './collect.ts';
import { collectionStatus, issueDetail } from './query.ts';

let db: Database;
let close: () => Promise<void>;
let work: string;

beforeEach(async () => {
  ({ db, close } = await createTestDatabase());
  work = await realpath(await mkdtemp(join(tmpdir(), 'factorydeck-removal-')));
});

afterEach(async () => {
  await close();
  await rm(work, { recursive: true, force: true });
});

async function collectAll() {
  return collect(db, fakeCollectionInProcess());
}

async function setToken(slug: string, token: string): Promise<void> {
  await db
    .update(projectTable)
    .set({
      tokenCiphertext: encryptSecret(
        Buffer.from(FAKE_SECRET_KEY, 'base64'),
        { kind: 'project', projectId: await idOf(slug) },
        token,
      ),
    })
    .where(eq(projectTable.slug, slug));
}

async function idOf(slug: string): Promise<number> {
  const [row] = await db
    .select({ id: projectTable.id })
    .from(projectTable)
    .where(eq(projectTable.slug, slug));
  return row?.id ?? 0;
}

async function removeToken(slug: string): Promise<void> {
  await gitHostTokenStore(db).forget(await idOf(slug));
}

async function collectWhile(meanwhile: () => Promise<void>) {
  const fake = await fakeCollection();
  const run = hostCliRunner(fake.hostCli);
  let done = false;
  return collect(db, {
    ...fake,
    runHostCli: async (call) => {
      if (!done) {
        done = true;
        await meanwhile();
      }
      return run(call);
    },
  });
}

async function status() {
  return collectionStatus(db, { manager: true });
}

async function failing(slug: string): Promise<void> {
  await setToken(slug, join(work, 'no-such-token'));
}

describe('removing a token', () => {
  it('clears the failure of that project only and keeps its collected data', async () => {
    const app = await addProject(db, work, 'app', github());
    const api = await addProject(db, work, 'api', github());
    await collectAll();
    await failing(app);
    await failing(api);
    await collectAll();

    await removeToken(app);

    expect(await status()).toMatchObject({
      failures: [{ project: api, reason: 'Bad token' }],
      missingTokens: [{ project: app, name: 'app' }],
    });
    expect((await issueDetail(db, app, '1'))?.title).toBe('Issue 1');
  });

  it('does not bring the old failure back when a token is set again', async () => {
    const app = await addProject(db, work, 'app', github());
    await failing(app);
    await collectAll();
    await removeToken(app);

    await failing(app);

    expect(await status()).toMatchObject({ failures: [], missingTokens: [] });
    await collectAll();
    expect(await status()).toMatchObject({
      failures: [{ project: app, reason: 'Bad token' }],
    });
  });

  it(
    'stores no failure when a running collection fails after the removal',
    async () => {
      const app = await addProject(db, work, 'app', github());
      await failing(app);

      const result = await collectWhile(() => removeToken(app));

      expect(result.failures).toMatchObject([{ project: app }]);
      expect(await status()).toMatchObject({
        failures: [],
        missingTokens: [{ project: app, name: 'app' }],
      });
    },
    SPAWNED_CLI_TIMEOUT_MS,
  );

  it(
    'stores no failure of that run when the token is set again before it fails',
    async () => {
      const app = await addProject(db, work, 'app', github());
      await failing(app);

      await collectWhile(async () => {
        await removeToken(app);
        await failing(app);
      });

      expect(await status()).toMatchObject({ failures: [], missingTokens: [] });
    },
    SPAWNED_CLI_TIMEOUT_MS,
  );

  it(
    'stores no Unknown git host failure for a token removed during the run',
    async () => {
      await addProject(db, work, 'api', github());
      const app = await addProject(db, work, 'app', github());
      await db
        .update(projectTable)
        .set({ gitHost: null })
        .where(eq(projectTable.slug, app));

      await collectWhile(() => removeToken(app));

      expect(await status()).toMatchObject({
        failures: [],
        missingTokens: [{ project: app, name: 'app' }],
      });
    },
    SPAWNED_CLI_TIMEOUT_MS,
  );

  it(
    'still stores the failure of a token replaced during the run',
    async () => {
      const app = await addProject(db, work, 'app', github());
      await failing(app);

      await collectWhile(() => setToken(app, join(work, 'another-token')));

      expect(await status()).toMatchObject({
        failures: [{ project: app, reason: 'Bad token' }],
      });
    },
    SPAWNED_CLI_TIMEOUT_MS,
  );
});
