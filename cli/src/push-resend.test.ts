import { mkdir, readFile, stat, writeFile } from 'node:fs/promises';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { readState } from './push/state.ts';
import {
  type FakeContext,
  fakeContext,
  removeContext,
  runIn,
} from './test/fake-context.ts';
import {
  type FakeDashboard,
  sentThreads,
  startFakeDashboard,
} from './test/fake-dashboard.ts';
import {
  type Project,
  makeProject,
  saveToken,
  statePath,
  writeSession,
} from './test/push-fixtures.ts';

vi.mock('../../src/cli-ingest/batch.ts', async (original) => ({
  ...(await original<Record<string, unknown>>()),
  PARSER_VERSION: 2,
}));

const OLD = 'claude-code/s-old/main';
const CURRENT = 'claude-code/s-cur/main';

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

const origin = (): string => dashboard.origin;

const paused = (): string =>
  `${origin()} runs an older FactoryDeck: sending with this CLI is paused until it is updated.`;

async function storedByOlderParser(
  sessionId: string,
  requests: string[],
): Promise<number> {
  const log = await writeSession(context, sessionId, shop.root, requests);
  const size = (await stat(log)).size;
  dashboard.stored.set(`claude-code/${sessionId}/main`, {
    readTo: size,
    parserVersion: 1,
    readerState: null,
  });
  return size;
}

function ingestRequests(server: FakeDashboard = dashboard): number {
  return server.server.received.filter((r) => r.path === '/api/cli/ingest')
    .length;
}

describe('factorydeck push after a parser upgrade', () => {
  it('resends from 0 a log stored by an older parser and continues the others from their offset', async () => {
    await writeSession(context, 's-cur', shop.root, ['c1']);
    expect((await runIn(context, ['push'])).code).toBe(0);
    const firstReadTo = dashboard.stored.get(CURRENT)?.readTo;
    await writeSession(context, 's-cur', shop.root, ['c2']);
    const oldSize = await storedByOlderParser('s-old', ['o1', 'o2']);
    dashboard.batches.length = 0;
    const ran = await runIn(context, ['push']);
    expect(ran).toEqual({
      code: 0,
      stdout: [
        `${origin()}: 2 sessions, 3 API calls, 0 frictions sent, 1 log resent.`,
      ],
      stderr: [],
    });
    const threads = sentThreads(dashboard);
    expect(threads.find((t) => t.fileKey === OLD)?.from).toBe(0);
    expect(threads.find((t) => t.fileKey === CURRENT)?.from).toBe(firstReadTo);
    expect(dashboard.batches.every((b) => b.parserVersion === 2)).toBe(true);
    expect(dashboard.stored.get(OLD)).toMatchObject({
      readTo: oldSize,
      parserVersion: 2,
    });
    const saved = await readState(statePath(context));
    expect(saved.servers[origin()]?.[OLD]).toMatchObject({
      readTo: oldSize,
      parserVersion: 2,
      size: oldSize,
    });
    const again = await runIn(context, ['push']);
    expect(again.stdout).toEqual([`${origin()}: nothing new.`]);
  });

  it('counts several resent logs in the plural', async () => {
    await storedByOlderParser('s-a', ['a1']);
    await storedByOlderParser('s-b', ['b1']);
    const ran = await runIn(context, ['push']);
    expect(ran.stdout).toEqual([
      `${origin()}: 2 sessions, 2 API calls, 0 frictions sent, 2 logs resent.`,
    ]);
  });

  it('leaves a log no longer on the machine as it was', async () => {
    await storedByOlderParser('s-old', ['o1']);
    const gone = 'claude-code/s-gone/main';
    const goneOffset = { readTo: 99, parserVersion: 1, readerState: null };
    dashboard.stored.set(gone, goneOffset);
    const state = {
      version: 1,
      servers: {
        [origin()]: { [gone]: { ...goneOffset, size: 99 } },
      },
      projects: {},
      lastPush: null,
    };
    await mkdir(context.home, { recursive: true });
    await writeFile(statePath(context), JSON.stringify(state));
    const ran = await runIn(context, ['push']);
    expect(ran.code).toBe(0);
    expect(sentThreads(dashboard).map((t) => t.fileKey)).toEqual([OLD]);
    expect(dashboard.offsetRequests.flat()).not.toContain(gone);
    expect(dashboard.stored.get(gone)).toEqual(goneOffset);
    const saved = await readState(statePath(context));
    expect(saved.servers[origin()]?.[gone]).toEqual({
      ...goneOffset,
      size: 99,
    });
  });

  it('pauses sending to a server older than the CLI', async () => {
    await storedByOlderParser('s-old', ['o1']);
    dashboard.version = 1;
    const ran = await runIn(context, ['push']);
    expect(ran).toEqual({ code: 1, stdout: [], stderr: [paused()] });
    expect(dashboard.server.received.map((r) => r.path)).toEqual([
      '/api/cli/version',
    ]);
  });

  it('pauses sending to a server without the version route', async () => {
    await writeSession(context, 's-1', shop.root, ['r1']);
    dashboard.versionReplies.push({ status: 404 });
    const ran = await runIn(context, ['push']);
    expect(ran).toEqual({ code: 1, stdout: [], stderr: [paused()] });
    expect(ingestRequests()).toBe(0);
  });

  it('sends normally to a server newer than the CLI', async () => {
    await writeSession(context, 's-1', shop.root, ['r1']);
    dashboard.version = 3;
    const ran = await runIn(context, ['push']);
    expect(ran).toEqual({
      code: 0,
      stdout: [`${origin()}: 1 sessions, 1 API calls, 0 frictions sent.`],
      stderr: [],
    });
  });

  it('asks the version once per push, with the token', async () => {
    await writeSession(context, 's-1', shop.root, ['r1']);
    await runIn(context, ['push']);
    const asked = dashboard.server.received.filter(
      (r) => r.path === '/api/cli/version',
    );
    expect(asked).toHaveLength(1);
    expect(asked[0]).toMatchObject({
      method: 'GET',
      authorization: `Bearer ${dashboard.token}`,
    });
  });

  it.each([
    [401, (o: string) => `Token refused by ${o}: run factorydeck login ${o}.`],
    [503, (o: string) => `Could not reach ${o}, will send next time.`],
  ])('prints a %i answer to the version', async (status, line) => {
    await writeSession(context, 's-1', shop.root, ['r1']);
    dashboard.versionReplies.push({ status, body: { error: 'No' } });
    const ran = await runIn(context, ['push']);
    expect(ran).toEqual({ code: 1, stdout: [], stderr: [line(origin())] });
    expect(ingestRequests()).toBe(0);
  });

  it('gives up on a version that does not answer within its timeout', async () => {
    await writeSession(context, 's-1', shop.root, ['r1']);
    dashboard.versionReplies.push('hang');
    context.timeoutMs = 50;
    const ran = await runIn(context, ['push']);
    expect(ran).toEqual({
      code: 1,
      stdout: [],
      stderr: [`Could not reach ${origin()}, will send next time.`],
    });
  });

  it('pauses on an Update the server refusal while sending', async () => {
    await writeSession(context, 's-1', shop.root, ['r1']);
    dashboard.ingestReplies.push({
      status: 409,
      body: { error: 'Update the server', parserVersion: 1 },
    });
    const ran = await runIn(context, ['push']);
    expect(ran).toEqual({ code: 1, stdout: [], stderr: [paused()] });
  });

  it('asks to update the CLI when the server has data from a newer parser, and continues the other servers', async () => {
    const other = await startFakeDashboard('fdk_other');
    try {
      await saveToken(context, {
        [dashboard.origin]: dashboard.token,
        [other.origin]: other.token,
      });
      const blog = await makeProject(context, 'blog', {
        dashboard: other.origin,
      });
      await writeSession(context, 's-1', shop.root, ['r1']);
      await writeSession(context, 's-2', blog.root, ['r2']);
      dashboard.ingestReplies.push({
        status: 409,
        body: {
          error: 'Parser too old, update the CLI',
          fileKey: 'claude-code/s-1/main',
          parserVersion: 3,
        },
      });
      const ran = await runIn(context, ['push']);
      expect(ran.code).toBe(1);
      expect(ran.stderr).toEqual([
        `${origin()} has data from a newer parser. Update the CLI: npm i -g factorydeck`,
      ]);
      expect(ran.stdout).toEqual([
        `${other.origin}: 1 sessions, 1 API calls, 0 frictions sent.`,
      ]);
      expect(ingestRequests()).toBe(1);
    } finally {
      await other.close();
    }
  });

  it('retries a resend after an offset mismatch from the server offset when it is at the new version', async () => {
    await writeSession(context, 's-old', shop.root, ['o1']);
    expect((await runIn(context, ['push'])).code).toBe(0);
    const afterFirstLine = dashboard.stored.get(OLD);
    const log = await writeSession(context, 's-old', shop.root, ['o2']);
    const size = (await stat(log)).size;
    dashboard.stored.set(OLD, {
      readTo: size,
      parserVersion: 1,
      readerState: null,
    });
    const firstLine = (await readFile(log, 'utf8')).indexOf('\n') + 1;
    expect(afterFirstLine?.readTo).toBe(firstLine);
    const bodies: { threads: { from: number }[] }[] = [];
    dashboard.server.route('POST /api/cli/ingest', (received) => {
      bodies.push(received.body as { threads: { from: number }[] });
      if (bodies.length === 1 && afterFirstLine !== undefined) {
        dashboard.stored.set(OLD, afterFirstLine);
        return {
          status: 409,
          body: {
            error: 'Offset mismatch',
            mismatches: [{ fileKey: OLD, readTo: firstLine }],
          },
        };
      }
      return { status: 200, body: { sessions: 1, threads: 1, apiCalls: 1 } };
    });
    const ran = await runIn(context, ['push']);
    expect(ran.code).toBe(0);
    expect(bodies.map((b) => b.threads[0]?.from)).toEqual([0, firstLine]);
    expect(ran.stdout).toEqual([
      `${origin()}: 1 sessions, 1 API calls, 0 frictions sent, 1 log resent.`,
    ]);
  });

  it('retries a resend after an offset mismatch from 0 when the server is still at the old version', async () => {
    await storedByOlderParser('s-old', ['o1']);
    dashboard.ingestReplies.push({
      status: 409,
      body: {
        error: 'Offset mismatch',
        mismatches: [{ fileKey: OLD, readTo: 5 }],
      },
    });
    const ran = await runIn(context, ['push']);
    expect(ran.code).toBe(0);
    expect(sentThreads(dashboard).map((t) => t.from)).toEqual([0]);
    expect(dashboard.offsetRequests).toEqual([[OLD], [OLD]]);
    expect(ran.stdout).toEqual([
      `${origin()}: 1 sessions, 1 API calls, 0 frictions sent, 1 log resent.`,
    ]);
  });
});
