import { rm, stat, truncate } from 'node:fs/promises';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { PARSER_VERSION } from '../../src/cli-ingest/batch.ts';
import {
  type FakeDashboard,
  sentThreads,
  startFakeDashboard,
} from './test/fake-dashboard.ts';
import { readState } from './push/state.ts';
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
  writeCodexRollout,
  writeSession,
} from './test/push-fixtures.ts';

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

describe('factorydeck push', () => {
  it('sends a first push, nothing on a second, and only the new lines on a third', async () => {
    const shop = await makeProject(context, 'shop', {
      dashboard: `${dashboard.origin}/team/`,
    });
    const log = await writeSession(context, 's-1', shop.root, ['r1', 'r2']);

    const first = await runIn(context, ['push']);
    expect(first).toEqual({
      code: 0,
      stdout: [
        `${dashboard.origin}: 1 sessions, 2 API calls, 0 frictions sent.`,
      ],
      stderr: [],
    });
    const [thread] = sentThreads(dashboard);
    expect(thread).toMatchObject({
      fileKey: 'claude-code/s-1/main',
      remote: 'https://github.com/acme/shop',
      from: 0,
      readTo: (await stat(log)).size,
    });
    expect(dashboard.server.received.at(-1)?.encoding).toBe('gzip');

    const second = await runIn(context, ['push']);
    expect(second.stdout).toEqual([`${dashboard.origin}: nothing new.`]);
    expect(dashboard.offsetRequests).toHaveLength(1);

    const before = (await stat(log)).size;
    await writeSession(context, 's-1', shop.root, ['r3']);
    const third = await runIn(context, ['push']);
    expect(third.stdout).toEqual([
      `${dashboard.origin}: 1 sessions, 1 API calls, 0 frictions sent.`,
    ]);
    expect(sentThreads(dashboard).at(-1)).toMatchObject({
      from: before,
      readTo: (await stat(log)).size,
    });
    expect(sentThreads(dashboard).at(-1)?.apiCalls).toHaveLength(1);
  });

  it('saves its state and the last push', async () => {
    const shop = await makeProject(context, 'shop', {
      dashboard: dashboard.origin,
    });
    const log = await writeSession(context, 's-1', shop.root, ['r1']);
    await runIn(context, ['push']);
    const state = await readState(statePath(context));
    const size = (await stat(log)).size;
    const entry = state.servers[dashboard.origin]?.['claude-code/s-1/main'];
    expect(entry).toMatchObject({
      readTo: size,
      parserVersion: PARSER_VERSION,
      size,
    });
    expect(entry?.readerState).not.toBeNull();
    expect(state.projects[shop.root]).toEqual({
      dashboardOrigin: dashboard.origin,
      remote: 'github.com/acme/shop',
    });
    expect(state.lastPush).toEqual({
      startedAt: '2026-01-02T03:04:05.000Z',
      finishedAt: '2026-01-02T03:04:05.000Z',
      exitCode: 0,
    });
  });

  it('sends each project to its own server, sorted by origin', async () => {
    const other = await startFakeDashboard('fdk_other');
    try {
      await saveToken(context, {
        [dashboard.origin]: dashboard.token,
        [other.origin]: other.token,
      });
      const shop = await makeProject(context, 'shop', {
        dashboard: dashboard.origin,
      });
      const blog = await makeProject(context, 'blog', {
        dashboard: other.origin,
      });
      await writeSession(context, 's-shop', shop.root, ['r1']);
      await writeSession(context, 's-blog', blog.root, ['r2', 'r3']);
      await writeCodexRollout(context, 'c-blog', blog.root);
      const ran = await runIn(context, ['push']);
      expect(ran.code).toBe(0);
      expect(ran.stdout).toEqual(
        [
          `${dashboard.origin}: 1 sessions, 1 API calls, 0 frictions sent.`,
          `${other.origin}: 2 sessions, 2 API calls, 0 frictions sent.`,
        ].sort(),
      );
      expect(sentThreads(dashboard).map((t) => t.fileKey)).toEqual([
        'claude-code/s-shop/main',
      ]);
      expect(
        sentThreads(other)
          .map((t) => t.fileKey)
          .sort(),
      ).toEqual(['claude-code/s-blog/main', 'codex/c-blog/main']);
    } finally {
      await other.close();
    }
  });

  it('sends only the projects of --server', async () => {
    const shop = await makeProject(context, 'shop', {
      dashboard: dashboard.origin,
    });
    await writeSession(context, 's-1', shop.root, ['r1']);
    const ran = await runIn(context, ['push', '--server', 'http://a.test']);
    expect(ran).toEqual({
      code: 0,
      stdout: ['No factory project has a dashboard.url on http://a.test.'],
      stderr: [],
    });
    const only = await runIn(context, ['push', '--server', dashboard.origin]);
    expect(only.stdout).toHaveLength(1);
    expect(sentThreads(dashboard)).toHaveLength(1);
  });

  it('skips a server without a token, with exit 1', async () => {
    const shop = await makeProject(context, 'shop', {
      dashboard: dashboard.origin,
    });
    const blog = await makeProject(context, 'blog', {
      dashboard: 'http://127.0.0.1:9',
    });
    await writeSession(context, 's-1', shop.root, ['r1']);
    await writeSession(context, 's-2', blog.root, ['r2']);
    const ran = await runIn(context, ['push']);
    expect(ran).toEqual({
      code: 1,
      stdout: [
        `${dashboard.origin}: 1 sessions, 1 API calls, 0 frictions sent.`,
      ],
      stderr: [
        'Not logged in to http://127.0.0.1:9: run factorydeck login http://127.0.0.1:9.',
      ],
    });
  });

  it('skips projects without the factory or a dashboard.url, and says when none is left', async () => {
    const plain = await makeProject(context, 'plain', { dashboard: null });
    const empty = await makeProject(context, 'empty', { dashboard: '' });
    const gone = await makeProject(context, 'gone', {
      dashboard: dashboard.origin,
    });
    await rm(gone.factoryFile);
    await writeSession(context, 's-1', plain.root, ['r1']);
    await writeSession(context, 's-2', empty.root, ['r2']);
    await writeSession(context, 's-3', gone.root, ['r3']);
    expect(await runIn(context, ['push'])).toEqual({
      code: 0,
      stdout: ['No factory project has a dashboard.url.'],
      stderr: [],
    });
    expect(dashboard.server.received).toEqual([]);
  });

  it.each([
    ['not a URL', 'dashboard:\n  url: deck.example.test\n'],
    ['not a string', 'dashboard:\n  url: 42\n'],
    ['YAML that does not parse', 'dashboard: [\n'],
  ])('skips a project whose dashboard.url is %s', async (_case, yaml) => {
    const shop = await makeProject(context, 'shop', { factoryYaml: yaml });
    await writeSession(context, 's-1', shop.root, ['r1']);
    expect(await runIn(context, ['push'])).toEqual({
      code: 0,
      stdout: ['No factory project has a dashboard.url.'],
      stderr: [`Invalid dashboard.url in ${shop.root}`],
    });
  });

  it("continues from the server's offsets on a new machine", async () => {
    const shop = await makeProject(context, 'shop', {
      dashboard: dashboard.origin,
    });
    const log = await writeSession(context, 's-1', shop.root, ['r1', 'r2']);
    await runIn(context, ['push']);
    await rm(statePath(context));
    const sent = (await stat(log)).size;
    await writeSession(context, 's-1', shop.root, ['r3']);
    const ran = await runIn(context, ['push']);
    expect(ran.stdout).toEqual([
      `${dashboard.origin}: 1 sessions, 1 API calls, 0 frictions sent.`,
    ]);
    expect(sentThreads(dashboard).at(-1)).toMatchObject({ from: sent });
  });

  it('sends a log shorter than the stored offset again from 0', async () => {
    const shop = await makeProject(context, 'shop', {
      dashboard: dashboard.origin,
    });
    const log = await writeSession(context, 's-1', shop.root, ['r1', 'r2']);
    await runIn(context, ['push']);
    await truncate(log, 0);
    await writeSession(context, 's-1', shop.root, ['r9']);
    const ran = await runIn(context, ['push']);
    expect(ran.code).toBe(0);
    expect(sentThreads(dashboard).at(-1)).toMatchObject({
      from: 0,
      readTo: (await stat(log)).size,
    });
  });
});
