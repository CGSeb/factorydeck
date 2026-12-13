import { execFileSync } from 'node:child_process';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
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

const START = '2026-01-02T03:04:05.000Z';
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

function changedLine(root: string, from: string, to: string): string {
  const commands =
    to === 'none'
      ? 'factorydeck dashboard unset'
      : 'factorydeck dashboard set <url> or factorydeck dashboard unset';
  return `${root}: its origin remote changed from ${from} to ${to}, so nothing is sent. Run ${commands} in it.`;
}

async function logLines(): Promise<string[]> {
  const text = await readFile(path.join(context.home, 'push.log'), 'utf8');
  return text.split('\n').filter((line) => line !== '');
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

describe('a project whose origin remote changed', () => {
  let blog: Project;

  beforeEach(async () => {
    blog = await makeProject(context, 'blog', { dashboard: committed.origin });
    await writeSession(context, 's-blog', blog.root, ['r5']);
    await writeSettings({ [REMOTE]: mine.origin });
    await runIn(context, ['push']);
    await writeSession(context, 's-shop-2', shop.root, ['r6']);
  });

  it.each([
    [
      'changed',
      'https://github.com/acme/shop-renamed.git',
      'github.com/acme/shop-renamed',
    ],
    ['removed', null, 'none'],
  ])(
    'is not sent when the remote is %s, while the other projects are, and its record is kept',
    async (_, remote, shown) => {
      if (remote === null) git(shop.root, 'remote', 'remove', 'origin');
      else git(shop.root, 'remote', 'set-url', 'origin', remote);
      await writeSession(context, 's-blog', blog.root, ['r7']);
      const ran = await runIn(context, ['push']);
      expect(ran).toEqual({
        code: 1,
        stdout: [sentLine(committed, 1)],
        stderr: [changedLine(shop.root, REMOTE, shown)],
      });
      expect(sentTo(committed)).toEqual(['s-blog', 's-blog']);
      expect(sentTo(mine)).toEqual(['s-shop']);
      expect((await readState(statePath(context))).projects[shop.root]).toEqual(
        { dashboardOrigin: committed.origin, remote: REMOTE },
      );
    },
  );

  it('writes the line to push.log and exits 0 under --hook', async () => {
    git(
      shop.root,
      'remote',
      'set-url',
      'origin',
      'git@github.com:acme/new.git',
    );
    expect(await runIn(context, ['push', '--background'])).toEqual({
      code: 0,
      stdout: [],
      stderr: [],
    });
    const line = changedLine(shop.root, REMOTE, 'github.com/acme/new');
    expect(
      (await logLines()).filter((logged) => logged.endsWith(` error: ${line}`)),
    ).toHaveLength(1);
    expect(sentTo(mine)).toEqual(['s-shop']);
  });

  it('is settled by set in it, which sends it to the new setting', async () => {
    git(
      shop.root,
      'remote',
      'set-url',
      'origin',
      'git@github.com:acme/new.git',
    );
    await runIn(context, ['dashboard', 'set', mine.origin]);
    const ran = await runIn(context, ['push']);
    expect(ran).toEqual({
      code: 0,
      stdout: [`${committed.origin}: nothing new.`, sentLine(mine, 1)].sort(),
      stderr: [],
    });
    expect((await readState(statePath(context))).projects[shop.root]).toEqual({
      dashboardOrigin: committed.origin,
      remote: 'github.com/acme/new',
    });
  });

  it('is settled by unset in it, which sends it to its dashboard.url', async () => {
    git(
      shop.root,
      'remote',
      'set-url',
      'origin',
      'git@github.com:acme/new.git',
    );
    expect((await runIn(context, ['dashboard', 'unset'])).stdout).toEqual([
      'github.com/acme/new: no setting on this machine.',
      `${REMOTE}: the setting of this machine is removed.`,
    ]);
    const ran = await runIn(context, ['push']);
    expect(ran).toEqual({
      code: 0,
      stdout: [sentLine(committed, 2)],
      stderr: [],
    });
  });

  it('is sent as usual when the old remote has no setting', async () => {
    await writeSettings({});
    git(
      shop.root,
      'remote',
      'set-url',
      'origin',
      'git@github.com:acme/new.git',
    );
    expect((await runIn(context, ['push'])).code).toBe(0);
    expect(sentTo(committed)).toContain('s-shop-2');
  });
});

describe('a settings file that cannot be read', () => {
  beforeEach(async () => {
    await mkdir(context.home, { recursive: true });
    await writeFile(settingsFile(), '{ broken');
  });

  it('stops the push before anything is sent', async () => {
    expect(await runIn(context, ['push'])).toEqual({
      code: 1,
      stdout: [],
      stderr: [`Could not read ${settingsFile()}.`],
    });
    expect(committed.offsetRequests).toEqual([]);
    expect(await readFile(settingsFile(), 'utf8')).toBe('{ broken');
  });

  it('comes after an unreadable credentials.json', async () => {
    await writeFile(context.credentials, '{ broken');
    expect((await runIn(context, ['push'])).stderr).toEqual([
      `Could not read ${context.credentials}.`,
    ]);
  });

  it('exits 0 with no output under --hook, the line written to push.log', async () => {
    expect(await runIn(context, ['push', '--background'])).toEqual({
      code: 0,
      stdout: [],
      stderr: [],
    });
    expect(await logLines()).toEqual([
      `${START} error: Could not read ${settingsFile()}.`,
    ]);
    expect(committed.offsetRequests).toEqual([]);
  });
});
