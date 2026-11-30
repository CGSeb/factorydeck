import { mkdir, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { readState } from './push/state.ts';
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
  type Project,
  assistantLine,
  claudeFolder,
  makeProject,
  saveToken,
  statePath,
  writeSession,
} from './test/push-fixtures.ts';

let context: FakeContext;
let dashboard: FakeDashboard;
let shop: Project;

beforeEach(async () => {
  context = await fakeContext();
  dashboard = await startFakeDashboard();
  await saveToken(context, { [dashboard.origin]: dashboard.token });
  shop = await makeProject(context, 'shop', { dashboard: dashboard.origin });
});

afterEach(async () => {
  await dashboard.close();
  await removeContext(context);
});

describe('factorydeck push offsets and versions', () => {
  it('asks offsets 500 keys a request, 5000 logs a round', async () => {
    const folder = path.join(claudeFolder(context), '-many');
    await mkdir(folder, { recursive: true });
    const line = assistantLine(shop.root, 'r1');
    for (let index = 0; index < 5001; index += 1) {
      await writeFile(path.join(folder, `s-${index}.jsonl`), line);
    }
    const ran = await runIn(context, ['push']);
    expect(ran.stdout).toEqual([
      `${dashboard.origin}: 5001 sessions, 5001 API calls, 0 frictions sent.`,
    ]);
    expect(dashboard.offsetRequests.map((keys) => keys.length)).toEqual([
      ...Array.from({ length: 10 }, () => 500),
      1,
    ]);
    expect(dashboard.batches.map((batch) => batch.threads.length)).toEqual([
      2000, 2000, 1000, 1,
    ]);
  }, 120_000);

  it("keeps the server's parser version after a thread sent from above 0", async () => {
    await writeSession(context, 's-1', shop.root, ['r1']);
    await runIn(context, ['push']);
    const key = 'claude-code/s-1/main';
    const stored = dashboard.stored.get(key);
    if (stored === undefined) throw new Error('Nothing stored');
    dashboard.stored.set(key, { ...stored, parserVersion: 7 });
    await rm(statePath(context));
    await writeSession(context, 's-1', shop.root, ['r2']);
    await runIn(context, ['push']);
    const saved = await readState(statePath(context));
    expect(dashboard.batches.at(-1)?.threads[0]?.from).toBe(stored.readTo);
    expect(saved.servers[dashboard.origin]?.[key]?.parserVersion).toBe(7);
  });
});
