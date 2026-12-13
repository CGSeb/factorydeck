import { chmod, mkdir, readFile, rm, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { COMMAND_HELP } from './help.ts';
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

async function writeSettings(text: string): Promise<void> {
  await mkdir(context.home, { recursive: true });
  await writeFile(settingsFile(), text);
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

describe('factorydeck dashboard set errors', () => {
  it.each([
    [['dashboard', 'list'], 'Unknown dashboard action: list.'],
    [['dashboard', 'set'], 'Missing server URL.'],
    [['dashboard', 'set', DECK, 'extra'], 'Unexpected argument: extra.'],
    [['dashboard', 'set', 'nope', 'extra'], 'Unexpected argument: extra.'],
    [['dashboard', 'unset', 'extra'], 'Unexpected argument: extra.'],
    [['dashboard', 'extra'], 'Unknown dashboard action: extra.'],
    [
      ['dashboard', 'set', DECK, '--server', DECK],
      'Option --server does not apply to dashboard.',
    ],
    [
      ['dashboard', '--server', DECK],
      'Option --server does not apply to dashboard.',
    ],
    [
      ['dashboard', 'set', 'deck.example.test'],
      'Invalid server URL: deck.example.test. It needs http:// or https://.',
    ],
  ])('refuses %j with exit 2 and stores nothing', async (argv, message) => {
    expect(await runIn(context, argv)).toEqual({
      code: 2,
      stdout: [],
      stderr: [message, ...COMMAND_HELP.dashboard],
    });
    await expect(stat(settingsFile())).rejects.toThrow('ENOENT');
  });

  it('refuses outside a git repository', async () => {
    context.cwd = context.homedir;
    for (const argv of [
      ['dashboard', 'set', DECK],
      ['dashboard', 'unset'],
    ]) {
      expect(await runIn(context, argv)).toEqual({
        code: 1,
        stdout: [],
        stderr: ['Not in a git repository.'],
      });
    }
    await expect(stat(settingsFile())).rejects.toThrow('ENOENT');
  });

  it('refuses a project without docs/agents/factory.yml', async () => {
    await rm(shop.factoryFile);
    expect(await runIn(context, ['dashboard', 'set', DECK])).toEqual({
      code: 1,
      stdout: [],
      stderr: [`No docs/agents/factory.yml in ${shop.root}.`],
    });
    await expect(stat(settingsFile())).rejects.toThrow('ENOENT');
  });

  it.each([null, '/srv/git/shop.git'])(
    'refuses an origin remote that is missing or cannot be normalised (%s)',
    async (remote) => {
      const blog = await makeProject(context, 'blog', { remote });
      context.cwd = blog.root;
      for (const argv of [
        ['dashboard', 'set', DECK],
        ['dashboard', 'unset'],
      ]) {
        expect(await runIn(context, argv)).toEqual({
          code: 1,
          stdout: [],
          stderr: [`No origin remote in ${blog.root}.`],
        });
      }
      await expect(stat(settingsFile())).rejects.toThrow('ENOENT');
    },
  );

  it.each([
    ['not JSON', '{ broken'],
    ['another version', JSON.stringify({ version: 2, projects: {} })],
    ['no projects', JSON.stringify({ version: 1 })],
    [
      'a value that is not an origin',
      JSON.stringify({
        version: 1,
        projects: { 'github.com/acme/blog': `${DECK}/team` },
      }),
    ],
    ['an empty remote', JSON.stringify({ version: 1, projects: { '': DECK } })],
    [
      'a value that is not a string',
      JSON.stringify({ version: 1, projects: { 'github.com/acme/blog': 1 } }),
    ],
  ])(
    'refuses an invalid settings file (%s) and leaves it as it is',
    async (_, text) => {
      await writeSettings(text);
      for (const argv of [
        ['dashboard', 'set', DECK],
        ['dashboard', 'unset'],
        ['dashboard'],
      ]) {
        expect(await runIn(context, argv)).toEqual({
          code: 1,
          stdout: [],
          stderr: [`Could not read ${settingsFile()}.`],
        });
      }
      expect(await readFile(settingsFile(), 'utf8')).toBe(text);
    },
  );

  it('refuses a settings file that cannot be read', async () => {
    await mkdir(settingsFile(), { recursive: true });
    expect(await runIn(context, ['dashboard', 'set', DECK])).toEqual({
      code: 1,
      stdout: [],
      stderr: [`Could not read ${settingsFile()}.`],
    });
  });

  it('checks the settings file before credentials.json, and stores nothing when credentials.json cannot be read', async () => {
    await writeFile(context.credentials, '{ broken');
    await writeSettings('{ broken');
    expect((await runIn(context, ['dashboard', 'set', DECK])).stderr).toEqual([
      `Could not read ${settingsFile()}.`,
    ]);
    await rm(settingsFile());
    expect(await runIn(context, ['dashboard', 'set', DECK])).toEqual({
      code: 1,
      stdout: [],
      stderr: [`Could not read ${context.credentials}.`],
    });
    await expect(stat(settingsFile())).rejects.toThrow('ENOENT');
  });

  it('prints a settings file that cannot be written', async () => {
    await chmod(context.home, 0o500);
    try {
      expect(await runIn(context, ['dashboard', 'set', DECK])).toEqual({
        code: 1,
        stdout: [],
        stderr: [`Could not write ${settingsFile()}.`],
      });
    } finally {
      await chmod(context.home, 0o700);
    }
  });
});
