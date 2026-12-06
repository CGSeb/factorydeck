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
  fakeCollection,
  fakeCollectionInProcess,
} from '../demo/fake-git-host-token.ts';
import { defaultTokenStore } from '../team/default-git-host-token.ts';
import { gitHostTokenStore } from '../team/git-host-token.ts';
import { encryptDefaultToken } from '../team/token-cipher.ts';
import {
  ISSUES,
  REVIEW,
  labelsOf as storedLabels,
  recorder,
  twoMerged,
} from '../test/flow-labels.ts';
import {
  SPAWNED_CLI_TIMEOUT_MS,
  addProject,
  cliCalls,
  remoteOfRoot,
} from '../test/git-host.ts';
import { createTestDatabase } from '../test/postgres.ts';
import { type CollectOptions, collect } from './collect.ts';

let db: Database;
let close: () => Promise<void>;
let work: string;

beforeEach(async () => {
  ({ db, close } = await createTestDatabase());
  work = await realpath(await mkdtemp(join(tmpdir(), 'factorydeck-flow-')));
});

afterEach(async () => {
  await close();
  await rm(work, { recursive: true, force: true });
});

function collectAll(options: Partial<CollectOptions> = {}) {
  return collect(db, { ...fakeCollectionInProcess(), ...options });
}

function labelsOf(root: string, number: number): Promise<string[]> {
  return storedLabels(db, root, number);
}

describe('flow label cleanup of a project', () => {
  it('leaves a project whose collection failed', async () => {
    const root = await addProject(db, work, 'app', {
      ...twoMerged(),
      fail: 'gh: Server Error (HTTP 500)',
    });
    const { calls, issueCli } = recorder();

    const result = await collectAll({ issueCli });

    expect(result.failures).toMatchObject([{ project: root }]);
    expect(calls).toEqual([]);
  });

  it('skips the cleanup when the project token is removed during the run', async () => {
    const root = await addProject(db, work, 'app', twoMerged());
    const [row] = await db
      .select({ id: projectTable.id })
      .from(projectTable)
      .where(eq(projectTable.slug, root));
    const fake = fakeCollectionInProcess();
    let removed: Promise<unknown> | undefined;
    const { calls, issueCli } = recorder();

    await collectAll({
      issueCli,
      readerCli: (target) => {
        const read = fake.readerCli(target);
        return async (args) => {
          removed ??= gitHostTokenStore(db).forget(row?.id ?? 0);
          await removed;
          return read(args);
        };
      },
    });

    expect(calls).toEqual([]);
    expect(await labelsOf(root, 1)).toEqual(['spec', 'agent:review']);
  });

  it('skips the cleanup when the default token in use is removed during the run', async () => {
    const repository = 'example-org/app';
    const slug = await addProject(db, work, 'app', {
      ...twoMerged(),
      repository,
    });
    const remote = `github.com/${repository}`;
    await db
      .update(rootRemote)
      .set({ remote })
      .where(eq(rootRemote.remote, await remoteOfRoot(db, slug)));
    await db
      .update(projectTable)
      .set({ remote, gitHost: null, tokenCiphertext: null })
      .where(eq(projectTable.slug, slug));
    await db.insert(defaultGitHostToken).values({
      host: 'github.com',
      tokenCiphertext: encryptDefaultToken(
        Buffer.from(FAKE_SECRET_KEY, 'base64'),
        'github.com',
        fakeGitHostToken(slug),
      ),
    });
    const fake = fakeCollectionInProcess();
    let removed: Promise<void> | undefined;
    const { calls, issueCli } = recorder();

    const result = await collectAll({
      issueCli,
      readerCli: (target) => {
        const read = fake.readerCli(target);
        return async (args) => {
          removed ??= defaultTokenStore(db).forget('github.com');
          await removed;
          return read(args);
        };
      },
    });

    expect(result).toMatchObject({ projects: 1, failures: [] });
    expect(calls).toEqual([]);
  });

  it(
    'runs the removals through the git host CLI, with the token of the collection',
    async () => {
      const root = await addProject(db, work, 'app', twoMerged());

      const result = await collect(db, await fakeCollection());

      expect(result.flowLabelFailures).toEqual([]);
      const removals = (await cliCalls(root)).filter((call) =>
        call.args.includes('DELETE'),
      );
      expect(removals.map((call) => call.args.at(-1))).toEqual([
        `${ISSUES}/2/labels/${REVIEW}`,
        `${ISSUES}/1/labels/${REVIEW}`,
      ]);
      for (const call of removals) {
        expect(call.token).toBe(fakeGitHostToken(root));
        expect(call.env).toEqual(
          expect.arrayContaining(['GH_TOKEN', 'GH_PROMPT_DISABLED']),
        );
      }
      expect(await labelsOf(root, 1)).toEqual(['spec']);
    },
    SPAWNED_CLI_TIMEOUT_MS,
  );
});
