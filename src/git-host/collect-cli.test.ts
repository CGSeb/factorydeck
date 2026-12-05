import { mkdtemp, realpath, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { Database } from '../db/client.ts';
import { fakeCollection } from '../demo/fake-git-host-token.ts';
import { hostCliRunner } from '../team/host-cli.ts';
import {
  SPAWNED_CLI_TIMEOUT_MS,
  addProject,
  github,
} from '../test/git-host.ts';
import { createTestDatabase } from '../test/postgres.ts';
import { type CollectOptions, collect, collectSummary } from './collect.ts';

let db: Database;
let close: () => Promise<void>;
let work: string;

beforeEach(async () => {
  ({ db, close } = await createTestDatabase());
  work = await realpath(await mkdtemp(join(tmpdir(), 'factorydeck-cli-')));
});

afterEach(async () => {
  await close();
  await rm(work, { recursive: true, force: true });
});

async function collectSpawned(options: Partial<CollectOptions> = {}) {
  return collect(db, { ...(await fakeCollection()), ...options });
}

describe('collect through the git host CLI', () => {
  it(
    'reports a missing CLI',
    async () => {
      await addProject(db, work, 'app', github());
      const commands = { github: join(work, 'no-such-gh') };
      const missing = await collectSpawned({
        hostCli: { commands },
        runHostCli: hostCliRunner({ commands }),
      });
      expect(collectSummary(missing).slice(1)).toEqual([
        'Could not read GitHub for app: gh not found on the server.',
      ]);
    },
    SPAWNED_CLI_TIMEOUT_MS,
  );

  it(
    'reports a CLI that does not answer',
    async () => {
      await addProject(db, work, 'slow', { ...github(), hang: true });
      const result = await collectSpawned({ timeoutMs: 200 });
      expect(collectSummary(result).slice(1)).toEqual([
        expect.stringMatching(
          /^Could not read GitHub for slow: .*gh did not answer within \d+ seconds\.$/,
        ),
      ]);
    },
    SPAWNED_CLI_TIMEOUT_MS,
  );
});
