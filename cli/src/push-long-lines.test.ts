import { appendFile, stat } from 'node:fs/promises';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  type FakeDashboard,
  sentThreads,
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
  makeProject,
  saveToken,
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

const HUGE_LINE = `${JSON.stringify({ type: 'user', text: 'x'.repeat(21 * 1024 * 1024) })}\n`;

function summary(sessions: number, apiCalls: number): string {
  return `${dashboard.origin}: ${sessions} sessions, ${apiCalls} API calls, 0 frictions sent.`;
}

function beforeBatch(act: (batch: number) => void): void {
  const send = context.fetch;
  let batches = 0;
  context.fetch = async (input, init) => {
    const url = input instanceof Request ? input.url : input.toString();
    if (url.endsWith('/api/cli/ingest')) {
      batches += 1;
      act(batches);
    }
    return send(input, init);
  };
}

describe('factorydeck push with lines over 20 MB', () => {
  it('skips such a line, sends the lines around it and counts it', async () => {
    const log = await writeSession(context, 's-1', shop.root, ['r1']);
    await appendFile(log, HUGE_LINE);
    await writeSession(context, 's-1', shop.root, ['r2']);
    const ran = await runIn(context, ['push']);
    expect(ran.stdout).toEqual([
      `${summary(1, 2)} (1 line over 20 MB skipped)`,
    ]);
    const threads = sentThreads(dashboard);
    expect(threads.length).toBeGreaterThanOrEqual(3);
    expect(threads.at(-1)?.readTo).toBe((await stat(log)).size);
    expect(threads.map((t) => t.from).slice(1)).toEqual(
      threads.map((t) => t.readTo).slice(0, -1),
    );
    expect(JSON.stringify(threads)).not.toContain('xxxxxxxx');
    await writeSession(context, 's-1', shop.root, ['r3']);
    expect((await runIn(context, ['push'])).stdout).toEqual([summary(1, 1)]);
  }, 30_000);

  it("counts the lines of all of a server's projects together, and of no other server", async () => {
    const other = await startFakeDashboard();
    try {
      await saveToken(context, {
        [dashboard.origin]: dashboard.token,
        [other.origin]: other.token,
      });
      const blog = await makeProject(context, 'blog', {
        dashboard: dashboard.origin,
      });
      const docs = await makeProject(context, 'docs', {
        dashboard: other.origin,
      });
      for (const [id, project] of [
        ['s-1', shop],
        ['s-2', blog],
      ] as const) {
        const log = await writeSession(context, id, project.root, [`a-${id}`]);
        await appendFile(log, HUGE_LINE);
      }
      await writeSession(context, 's-3', docs.root, ['r3']);
      const ran = await runIn(context, ['push']);
      expect([...ran.stdout].sort()).toEqual(
        [
          `${summary(2, 2)} (2 lines over 20 MB skipped)`,
          `${other.origin}: 1 sessions, 1 API calls, 0 frictions sent.`,
        ].sort(),
      );
    } finally {
      await other.close();
    }
  }, 60_000);

  it('counts a line only once the batch that moves past it is accepted', async () => {
    const log = await writeSession(context, 's-1', shop.root, ['r1']);
    await appendFile(log, HUGE_LINE);
    await writeSession(context, 's-1', shop.root, ['r2']);
    beforeBatch((batch) => {
      if (batch === 2) {
        dashboard.ingestReplies.push({ status: 503, body: {} });
      }
    });
    const failed = await runIn(context, ['push']);
    expect(failed.stdout).toEqual([summary(1, 1)]);
    expect(failed.stderr).toEqual([
      `Could not reach ${dashboard.origin}, will send next time.`,
    ]);
    expect((await runIn(context, ['push'])).stdout).toEqual([
      `${summary(1, 1)} (1 line over 20 MB skipped)`,
    ]);
  }, 30_000);

  it('counts once a line it has to skip again after an offset mismatch', async () => {
    const log = await writeSession(context, 's-1', shop.root, ['r1']);
    const before = (await stat(log)).size;
    await appendFile(log, HUGE_LINE);
    await writeSession(context, 's-1', shop.root, ['r2']);
    let batches = 0;
    beforeBatch((batch) => {
      batches = batch;
      const stored = dashboard.stored.get('claude-code/s-1/main');
      if (batch === 3 && stored !== undefined) stored.readTo = before;
    });
    const ran = await runIn(context, ['push']);
    expect(batches).toBe(5);
    expect(ran.stdout).toEqual([
      `${summary(1, 2)} (1 line over 20 MB skipped)`,
    ]);
  }, 30_000);
});
