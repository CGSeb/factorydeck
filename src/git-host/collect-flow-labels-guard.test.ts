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
import { encryptSecret } from '../team/token-cipher.ts';
import {
  ISSUES,
  REVIEW,
  deleteOf,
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
import type { IssueCliFactory } from './issue-cli.ts';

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

async function onDefaultToken(): Promise<string> {
  const slug = await addProject(db, work, 'app', twoMerged());
  const remote = 'github.com/example-org/example-app';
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
    tokenCiphertext: encryptSecret(
      Buffer.from(FAKE_SECRET_KEY, 'base64'),
      { kind: 'default', host: 'github.com' },
      fakeGitHostToken(slug),
    ),
  });
  return slug;
}

function atFirstRemoval(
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

  it('leaves a project without an effective token', async () => {
    const root = await addProject(db, work, 'app', twoMerged());
    await db
      .update(projectTable)
      .set({ tokenCiphertext: null })
      .where(eq(projectTable.slug, root));
    const { calls, issueCli } = recorder();

    const result = await collectAll({ issueCli });

    expect(result.missingTokens).toMatchObject([{ project: root }]);
    expect(calls).toEqual([]);
  });

  it('stops the cleanup of a project removed during it, storing nothing', async () => {
    const root = await addProject(db, work, 'app', twoMerged());
    const { calls, issueCli } = recorder();

    await collectAll({
      issueCli: atFirstRemoval(issueCli, () =>
        db.delete(projectTable).where(eq(projectTable.slug, root)),
      ),
    });

    expect(calls).toEqual([deleteOf(2)]);
    expect(await labelsOf(root, 2)).toEqual(['spec', 'agent:review']);
  });

  it('stops the cleanup when the project token is removed during the run, storing nothing', async () => {
    const root = await addProject(db, work, 'app', twoMerged());
    const [row] = await db
      .select({ id: projectTable.id })
      .from(projectTable)
      .where(eq(projectTable.slug, root));
    const { calls, issueCli } = recorder();

    const result = await collectAll({
      issueCli: atFirstRemoval(issueCli, () =>
        gitHostTokenStore(db).forget(row?.id ?? 0),
      ),
    });

    expect(result).toMatchObject({ projects: 1, failures: [] });
    expect(calls).toEqual([deleteOf(2)]);
    expect(await labelsOf(root, 2)).toEqual(['spec', 'agent:review']);
  });

  it('skips the cleanup when the project token was removed while the project was read', async () => {
    const root = await addProject(db, work, 'app', twoMerged());
    const [row] = await db
      .select({ id: projectTable.id })
      .from(projectTable)
      .where(eq(projectTable.slug, root));
    const fake = fakeCollectionInProcess();
    let removed: Promise<unknown> | undefined;
    const { calls, issueCli } = recorder();

    const result = await collectAll({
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

    expect(result).toMatchObject({ projects: 1, failures: [] });
    expect(calls).toEqual([]);
    expect(await labelsOf(root, 1)).toEqual(['spec', 'agent:review']);
  });

  it('stops the cleanup when the default token in use is removed during the run, storing nothing', async () => {
    const slug = await onDefaultToken();
    const { calls, issueCli } = recorder();

    const result = await collectAll({
      issueCli: atFirstRemoval(issueCli, () =>
        defaultTokenStore(db).forget('github.com'),
      ),
    });

    expect(result).toMatchObject({ projects: 1, failures: [] });
    expect(calls).toEqual([deleteOf(2)]);
    expect(await labelsOf(slug, 2)).toEqual(['spec', 'agent:review']);
  });

  it('cleans a project read with a default token that stays', async () => {
    const slug = await onDefaultToken();
    const { calls, issueCli } = recorder();

    await collectAll({ issueCli });

    expect(calls).toHaveLength(2);
    expect(await labelsOf(slug, 1)).toEqual(['spec']);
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
