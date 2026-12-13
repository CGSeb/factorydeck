import { execFileSync } from 'node:child_process';
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { COMMAND_HELP, MAIN_HELP } from './help.ts';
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
  statePath,
} from './test/push-fixtures.ts';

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
  execFileSync('git', args, { cwd, stdio: 'ignore' });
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

describe('factorydeck dashboard unset', () => {
  it('removes the setting of its remote, and says when there is none', async () => {
    await writeSettings(
      JSON.stringify({
        version: 1,
        projects: {
          'github.com/acme/shop': DECK,
          'github.com/acme/blog': OTHER,
        },
      }),
    );
    expect(await runIn(context, ['dashboard', 'unset'])).toEqual({
      code: 0,
      stdout: ['github.com/acme/shop: the setting of this machine is removed.'],
      stderr: [],
    });
    expect(await settings()).toEqual({
      version: 1,
      projects: { 'github.com/acme/blog': OTHER },
    });
    expect(await runIn(context, ['dashboard', 'unset'])).toEqual({
      code: 0,
      stdout: ['github.com/acme/shop: no setting on this machine.'],
      stderr: [],
    });
  });

  it('does not need factory.yml', async () => {
    await runIn(context, ['dashboard', 'set', DECK]);
    await rm(shop.factoryFile);
    expect((await runIn(context, ['dashboard', 'unset'])).stdout).toEqual([
      'github.com/acme/shop: the setting of this machine is removed.',
    ]);
  });

  it('also removes the setting of the remote recorded at the last push, even with origin gone', async () => {
    await writeSettings(
      JSON.stringify({
        version: 1,
        projects: { 'github.com/acme/old': DECK },
      }),
    );
    await writeFile(
      statePath(context),
      JSON.stringify({
        version: 1,
        servers: {},
        projects: {
          [shop.root]: { dashboardOrigin: null, remote: 'github.com/acme/old' },
        },
        lastPush: null,
      }),
    );
    expect((await runIn(context, ['dashboard', 'unset'])).stdout).toEqual([
      'github.com/acme/shop: no setting on this machine.',
      'github.com/acme/old: the setting of this machine is removed.',
    ]);
    await writeSettings(
      JSON.stringify({
        version: 1,
        projects: { 'github.com/acme/old': DECK },
      }),
    );
    git(shop.root, 'remote', 'remove', 'origin');
    expect(await runIn(context, ['dashboard', 'unset'])).toEqual({
      code: 0,
      stdout: ['github.com/acme/old: the setting of this machine is removed.'],
      stderr: [],
    });
    expect(await settings()).toEqual({ version: 1, projects: {} });
  });
});

describe('factorydeck dashboard', () => {
  it('lists the settings sorted by remote, from any folder', async () => {
    await writeSettings(
      JSON.stringify({
        version: 1,
        projects: {
          'github.com/acme/shop': DECK,
          'gitlab.example.test/team/blog': OTHER,
          'bitbucket.org/acme/api': DECK,
        },
      }),
    );
    context.cwd = context.homedir;
    expect(await runIn(context, ['dashboard'])).toEqual({
      code: 0,
      stdout: [
        `bitbucket.org/acme/api  ${DECK}`,
        `github.com/acme/shop  ${DECK}`,
        `gitlab.example.test/team/blog  ${OTHER}`,
      ],
      stderr: [],
    });
    context.output.terminal = true;
    expect((await runIn(context, ['dashboard'])).stdout).toEqual([
      `bitbucket.org/acme/api         ${DECK}`,
      `github.com/acme/shop           ${DECK}`,
      `gitlab.example.test/team/blog  ${OTHER}`,
    ]);
  });

  it('says when there is no setting, with no file or an empty one', async () => {
    const none = {
      code: 0,
      stdout: ['No dashboard set on this machine.'],
      stderr: [],
    };
    expect(await runIn(context, ['dashboard'])).toEqual(none);
    await writeSettings('  \n');
    expect(await runIn(context, ['dashboard'])).toEqual(none);
    await writeSettings(JSON.stringify({ version: 1, projects: {} }));
    expect(await runIn(context, ['dashboard'])).toEqual(none);
  });

  it('has its line in the main help and its own help', async () => {
    expect(MAIN_HELP).toContain(
      "  dashboard       Show, set or unset where this machine sends a project's sessions",
    );
    for (const argv of [
      ['dashboard', '--help'],
      ['dashboard', 'set', '-h'],
      ['dashboard', 'unset', '--help'],
    ]) {
      expect(await runIn(context, argv)).toEqual({
        code: 0,
        stdout: COMMAND_HELP.dashboard,
        stderr: [],
      });
    }
    expect(COMMAND_HELP.dashboard.slice(0, 3)).toEqual([
      'Usage: factorydeck dashboard',
      '       factorydeck dashboard set <url>',
      '       factorydeck dashboard unset',
    ]);
  });
});
