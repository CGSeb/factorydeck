import { execFileSync } from 'node:child_process';
import { mkdir, rename, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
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

const REMOTE = 'github.com/acme/shop';

let context: FakeContext;
let committed: FakeDashboard;
let mine: FakeDashboard;
let shop: Project;

function settingsFile(): string {
  return path.join(context.home, 'dashboards.json');
}

async function writeSettings(projects: Record<string, string>): Promise<void> {
  await mkdir(context.home, { recursive: true });
  await writeFile(settingsFile(), JSON.stringify({ version: 1, projects }));
}

function sentTo(dashboard: FakeDashboard): string[] {
  return sentThreads(dashboard)
    .map((thread) => thread.sessionId)
    .sort();
}

function sentLine(dashboard: FakeDashboard, sessions: number): string {
  return `${dashboard.origin}: ${sessions} sessions, ${sessions} API calls, 0 frictions sent.`;
}

function git(cwd: string, ...args: string[]): void {
  execFileSync('git', args, { cwd, stdio: 'ignore' });
}

beforeEach(async () => {
  context = await fakeContext();
  committed = await startFakeDashboard('fdk_committed');
  mine = await startFakeDashboard('fdk_mine');
  await saveToken(context, {
    [committed.origin]: committed.token,
    [mine.origin]: mine.token,
  });
  shop = await makeProject(context, 'shop', { dashboard: committed.origin });
  await writeSession(context, 's-shop', shop.root, ['r1']);
  context.cwd = shop.root;
});

afterEach(async () => {
  await committed.close();
  await mine.close();
  await removeContext(context);
});

describe('factorydeck push with a setting of the machine', () => {
  it.each([
    ['another dashboard.url', null],
    ['no dashboard.url', 'version: 2\n'],
    ['an invalid dashboard.url', 'dashboard:\n  url: ftp://x.test\n'],
    ['a file that is not valid YAML', 'dashboard: [\n'],
  ])(
    'sends a project to the origin of its setting, whatever its file says (%s)',
    async (_, yaml) => {
      if (yaml !== null) await writeFile(shop.factoryFile, yaml);
      await writeSettings({ [REMOTE]: mine.origin });
      const ran = await runIn(context, ['push']);
      expect(ran).toEqual({
        code: 0,
        stdout: [sentLine(mine, 1)],
        stderr: [],
      });
      expect(sentTo(mine)).toEqual(['s-shop']);
      expect(committed.offsetRequests).toEqual([]);
      expect(committed.batches).toEqual([]);
      const state = await readState(statePath(context));
      expect(state.projects[shop.root]).toEqual({
        dashboardOrigin: yaml === null ? committed.origin : null,
        remote: REMOTE,
      });
    },
  );

  it('skips a project without docs/agents/factory.yml, setting or not', async () => {
    await rm(shop.factoryFile);
    await writeSettings({ [REMOTE]: mine.origin });
    expect(await runIn(context, ['push'])).toEqual({
      code: 0,
      stdout: ['No factory project has a dashboard.url.'],
      stderr: [],
    });
    expect(mine.batches).toEqual([]);
  });

  it('sends every session still on the machine to the new server, and follows factory.yml again after unset', async () => {
    await runIn(context, ['push']);
    expect(sentTo(committed)).toEqual(['s-shop']);
    await writeSession(context, 's-later', shop.root, ['r2']);

    expect((await runIn(context, ['dashboard', 'set', mine.origin])).code).toBe(
      0,
    );
    expect((await runIn(context, ['push'])).stdout).toEqual([
      sentLine(mine, 2),
    ]);
    expect(sentThreads(mine).map((thread) => thread.from)).toEqual([0, 0]);
    expect(sentTo(committed)).toEqual(['s-shop']);

    expect((await runIn(context, ['dashboard', 'unset'])).code).toBe(0);
    expect((await runIn(context, ['push'])).stdout).toEqual([
      sentLine(committed, 1),
    ]);
    expect(sentTo(committed)).toEqual(['s-later', 's-shop']);
  });

  it('filters --server on the address the project is sent to', async () => {
    await writeSettings({ [REMOTE]: mine.origin });
    expect(
      (await runIn(context, ['push', '--server', committed.origin])).stdout,
    ).toEqual([
      `No factory project has a dashboard.url on ${committed.origin}.`,
    ]);
    expect(
      (await runIn(context, ['push', '--server', mine.origin])).stdout,
    ).toEqual([sentLine(mine, 1)]);
    expect(committed.batches).toEqual([]);
  });

  it("sends a runner's clone to its runner's instance, setting or not", async () => {
    const url = new URL(committed.origin);
    const repo = path.join(
      context.home,
      'runner',
      `${url.hostname}-${url.port}`,
      'widgets',
      'repo',
    );
    await mkdir(path.join(repo, 'docs', 'agents'), { recursive: true });
    git(repo, 'init', '-q');
    git(
      repo,
      'remote',
      'add',
      'origin',
      'https://git.example.test/acme/widgets',
    );
    await writeFile(
      path.join(repo, 'docs', 'agents', 'factory.yml'),
      'version: 2\n',
    );
    await writeSession(context, 's-job', repo, ['r2']);
    await writeSettings({
      [REMOTE]: mine.origin,
      'git.example.test/acme/widgets': mine.origin,
    });
    expect((await runIn(context, ['push'])).stdout.sort()).toEqual(
      [sentLine(committed, 1), sentLine(mine, 1)].sort(),
    );
    expect(sentTo(committed)).toEqual(['s-job']);
    expect(sentTo(mine)).toEqual(['s-shop']);

    await saveToken(context, { [mine.origin]: mine.token });
    await writeSession(context, 's-job-2', repo, ['r3']);
    await runIn(context, ['push']);
    expect(sentTo(mine)).toEqual(['s-shop']);
  });
});

describe('a project whose folder is gone', () => {
  async function pushThenRemove(): Promise<void> {
    await runIn(context, ['push']);
    await rename(shop.root, `${shop.root}-moved`);
    await writeSession(context, 's-after', shop.root, ['r9']);
  }

  it('follows the setting of the remote recorded at its last push', async () => {
    await pushThenRemove();
    await writeSettings({ [REMOTE]: mine.origin });
    expect((await runIn(context, ['push'])).stdout).toEqual([
      sentLine(mine, 2),
    ]);
  });

  it('goes back to the recorded dashboard.url after unset, never to the address a setting gave', async () => {
    await writeSettings({ [REMOTE]: mine.origin });
    await pushThenRemove();
    expect(sentTo(mine)).toEqual(['s-shop']);
    await writeSettings({});
    expect((await runIn(context, ['push'])).stdout).toEqual([
      sentLine(committed, 2),
    ]);
    expect(sentTo(mine)).toEqual(['s-shop']);
  });

  it('is not sent after unset when its file had no dashboard.url', async () => {
    await writeFile(shop.factoryFile, 'version: 2\n');
    await writeSettings({ [REMOTE]: mine.origin });
    await pushThenRemove();
    await writeSettings({});
    expect(await runIn(context, ['push'])).toEqual({
      code: 0,
      stdout: ['No factory project has a dashboard.url.'],
      stderr: [],
    });
    expect(committed.batches).toEqual([]);
    expect((await readState(statePath(context))).projects[shop.root]).toEqual({
      dashboardOrigin: null,
      remote: REMOTE,
    });
  });
});
