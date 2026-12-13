import { execFileSync } from 'node:child_process';
import { mkdir, readFile, rm, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  type FakeContext,
  fakeContext,
  removeContext,
  runIn,
} from './test/fake-context.ts';
import { type Project, makeProject, saveToken } from './test/push-fixtures.ts';

const DECK = 'https://deck.example.test';
const OTHER = 'http://127.0.0.1:1';

let context: FakeContext;
let shop: Project;

function settingsFile(): string {
  return path.join(context.home, 'dashboards.json');
}

async function settings(): Promise<unknown> {
  return JSON.parse(await readFile(settingsFile(), 'utf8'));
}

async function writeSettings(text: string): Promise<void> {
  await mkdir(context.home, { recursive: true });
  await writeFile(settingsFile(), text);
}

function git(cwd: string, ...args: string[]): void {
  execFileSync(
    'git',
    ['-c', 'user.name=Test', '-c', 'user.email=test@example.test', ...args],
    { cwd, stdio: 'ignore' },
  );
}

beforeEach(async () => {
  context = await fakeContext();
  await saveToken(context, { [DECK]: 'fdk_deck' });
  shop = await makeProject(context, 'shop', { dashboard: OTHER });
  context.cwd = shop.root;
});

afterEach(async () => {
  await removeContext(context);
});

describe('factorydeck dashboard set', () => {
  it('stores the origin for the normalised origin remote, with mode 600, and sends no request', async () => {
    const ran = await runIn(context, ['dashboard', 'set', `${DECK}/team/?x=1`]);
    expect(ran).toEqual({
      code: 0,
      stdout: [`github.com/acme/shop: sessions are now sent to ${DECK}.`],
      stderr: [],
    });
    expect(await settings()).toEqual({
      version: 1,
      projects: { 'github.com/acme/shop': DECK },
    });
    expect((await stat(settingsFile())).mode & 0o777).toBe(0o600);
  });

  it('works from a subfolder and a worktree, for the remote of the main checkout', async () => {
    const folder = path.join(shop.root, 'src');
    await mkdir(folder);
    git(shop.root, 'commit', '-q', '--allow-empty', '-m', 'init');
    const worktree = path.join(path.dirname(shop.root), 'shop-feature');
    git(shop.root, 'worktree', 'add', '-q', worktree);
    git(worktree, 'remote', 'set-url', 'origin', 'https://elsewhere.test/a/b');
    git(shop.root, 'remote', 'set-url', 'origin', 'git@github.com:Acme/Shop');

    context.cwd = folder;
    expect((await runIn(context, ['dashboard', 'set', DECK])).stdout).toEqual([
      `github.com/acme/shop: sessions are now sent to ${DECK}.`,
    ]);
    context.cwd = worktree;
    expect((await runIn(context, ['dashboard', 'set', OTHER])).stdout).toEqual([
      `github.com/acme/shop: sessions are now sent to ${OTHER}.`,
      `Run factorydeck login ${OTHER}.`,
    ]);
    expect(await settings()).toEqual({
      version: 1,
      projects: { 'github.com/acme/shop': OTHER },
    });
  });

  it('keeps the settings of the other projects and drops unknown fields', async () => {
    await writeSettings(
      JSON.stringify({
        version: 1,
        extra: true,
        projects: { 'gitlab.example.test/team/blog': OTHER },
      }),
    );
    expect((await runIn(context, ['dashboard', 'set', DECK])).code).toBe(0);
    expect(await settings()).toEqual({
      version: 1,
      projects: {
        'gitlab.example.test/team/blog': OTHER,
        'github.com/acme/shop': DECK,
      },
    });
  });

  it('prints the login line when this machine has no login for the origin', async () => {
    await rm(context.credentials);
    const ran = await runIn(context, ['dashboard', 'set', DECK]);
    expect(ran.stdout).toEqual([
      `github.com/acme/shop: sessions are now sent to ${DECK}.`,
      `Run factorydeck login ${DECK}.`,
    ]);
  });

  it('prints no login line for the origin of a runner token', async () => {
    await rm(context.credentials);
    context.env['FACTORYDECK_URL'] = `${DECK}/`;
    context.env['FACTORYDECK_RUNNER_TOKEN'] = 'fdkr_test';
    const ran = await runIn(context, ['dashboard', 'set', DECK]);
    expect(ran.stdout).toEqual([
      `github.com/acme/shop: sessions are now sent to ${DECK}.`,
    ]);
  });

  it('stores the origin factory.yml names, or the one already stored, as usual', async () => {
    for (const url of [OTHER, OTHER]) {
      const ran = await runIn(context, ['dashboard', 'set', url]);
      expect(ran.code).toBe(0);
      expect(ran.stdout[0]).toBe(
        `github.com/acme/shop: sessions are now sent to ${OTHER}.`,
      );
    }
    expect(await settings()).toEqual({
      version: 1,
      projects: { 'github.com/acme/shop': OTHER },
    });
  });
});
