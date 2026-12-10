import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Database } from '../db/client.ts';
import { runnerList } from '../runners/list.ts';
import { pinnedCliLatestVersion } from '../runners/cli-latest.ts';
import { updateAvailable } from '../runners/semver.ts';
import { createTestDatabase } from '../test/postgres.ts';
import { createDemoManager } from './account.ts';
import {
  DEMO_CLI_LATEST_VERSION,
  DEMO_CLI_OLDER_VERSION,
  addDemoRunners,
} from './runners.ts';

const NOW = new Date('2026-03-12T15:30:00Z');

let db: Database;
let close: () => Promise<void>;

beforeAll(async () => {
  ({ db, close } = await createTestDatabase());
  await addDemoRunners(db, NOW, await createDemoManager(db, NOW));
});

afterAll(async () => {
  await close();
});

describe('the demo runners', () => {
  it('has one runner older than the synthetic latest CLI version, the others on it', async () => {
    const runners = await runnerList(db, () => NOW).list();
    expect(
      runners.map(({ name, version, online }) => ({ name, version, online })),
    ).toEqual([
      { name: 'Demo-Box', version: DEMO_CLI_OLDER_VERSION, online: true },
      { name: 'demo-runner', version: DEMO_CLI_LATEST_VERSION, online: true },
    ]);
    expect(
      runners.map(({ version }) =>
        updateAvailable(version, DEMO_CLI_LATEST_VERSION),
      ),
    ).toEqual([true, false]);
  });

  it('pins the synthetic latest version through the preload of pnpm demo', async () => {
    expect(pinnedCliLatestVersion()).toBeNull();
    await import('./cli-latest-preload.ts');
    expect(pinnedCliLatestVersion()).toBe(DEMO_CLI_LATEST_VERSION);
  });
});
