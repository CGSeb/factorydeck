import { mkdir, stat, writeFile } from 'node:fs/promises';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  type FakeDashboard,
  startFakeDashboard,
} from './test/fake-dashboard.ts';
import {
  type FakeContext,
  fakeContext,
  removeContext,
  runIn,
} from './test/fake-context.ts';
import {
  makeProject,
  saveToken,
  statePath,
  writeSession,
} from './test/push-fixtures.ts';

vi.mock('../../src/cli-ingest/batch.ts', async (original) => ({
  ...(await original<Record<string, unknown>>()),
  PARSER_VERSION: 2,
}));

let context: FakeContext;
let dashboard: FakeDashboard;

beforeEach(async () => {
  context = await fakeContext();
  dashboard = await startFakeDashboard();
  await saveToken(context, { [dashboard.origin]: dashboard.token });
});

afterEach(async () => {
  await dashboard.close();
  await removeContext(context);
});

describe('factorydeck push after a parser upgrade of the CLI', () => {
  it('asks again the offsets of an unchanged log whose local version is older', async () => {
    const shop = await makeProject(context, 'shop', {
      dashboard: dashboard.origin,
    });
    const log = await writeSession(context, 's-1', shop.root, ['r1']);
    const size = (await stat(log)).size;
    const key = 'claude-code/s-1/main';
    dashboard.stored.set(key, {
      readTo: size,
      parserVersion: 1,
      readerState: null,
    });
    await mkdir(context.home, { recursive: true });
    await writeFile(
      statePath(context),
      JSON.stringify({
        version: 1,
        servers: {
          [dashboard.origin]: {
            [key]: { readTo: size, readerState: null, parserVersion: 1, size },
          },
        },
        projects: {},
        lastPush: null,
      }),
    );
    const ran = await runIn(context, ['push']);
    expect(ran.code).toBe(0);
    expect(dashboard.offsetRequests).toEqual([[key]]);
  });
});
