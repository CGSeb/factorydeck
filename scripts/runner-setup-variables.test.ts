import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import * as options from '../cli/src/runner/options.ts';
import { invalidServerUrl, serverOrigin } from '../cli/src/origin.ts';
import { isRunnerName } from '../src/runners/runner-name.ts';
import { defaultRunnerName } from '../cli/src/runner-token.ts';
import { setup } from './runner-setup/setup.ts';
import * as variables from './runner-setup/variables.ts';
import { setupTest } from './runner-setup-fixture.ts';

const t = setupTest();

async function planOf(args: string[] = []): Promise<string[] | number> {
  const result = await setup(args, t.context());
  return 'plan' in result ? result.plan : result.code;
}

async function refused(args: string[] = []): Promise<string[]> {
  const result = await setup(args, t.context());
  expect(result.code).toBe(2);
  expect(t.calls).toEqual([]);
  return t.err;
}

async function storeLogin(origin: string, machine?: string): Promise<void> {
  const folder = path.join(t.home, '.config', 'factorydeck');
  await mkdir(folder, { recursive: true });
  await writeFile(
    path.join(folder, 'credentials.json'),
    JSON.stringify({
      version: 1,
      servers: { [origin]: { token: 'x', machine } },
    }),
  );
}

describe('the runner setup: required variables', () => {
  it('stops with one line per missing variable, FACTORYDECK_URL first, before any setup', async () => {
    t.env = {};
    expect(await refused()).toEqual([
      "Set FACTORYDECK_URL in the runner's .env.",
      "Set FACTORYDECK_RUNNER_TOKEN in the runner's .env.",
    ]);
  });

  it.each(['', '   ', '\t'])('counts the value %j as unset', async (blank) => {
    t.env = { FACTORYDECK_URL: blank, FACTORYDECK_RUNNER_TOKEN: 'fdr_x' };
    expect(await refused()).toEqual([
      "Set FACTORYDECK_URL in the runner's .env.",
    ]);
  });

  it('asks for the token alone when the URL is set', async () => {
    t.env = {
      FACTORYDECK_URL: 'https://deck.example.test',
      FACTORYDECK_RUNNER_TOKEN: ' ',
    };
    expect(await refused()).toEqual([
      "Set FACTORYDECK_RUNNER_TOKEN in the runner's .env.",
    ]);
  });

  it('needs no token when a login is stored for that URL, whatever its spelling', async () => {
    await storeLogin('https://deck.example.test');
    t.env = { FACTORYDECK_URL: 'HTTPS://Deck.example.test:443/runners/' };
    expect(await planOf()).toEqual(expect.arrayContaining(['container-1']));
  });

  it('still needs the token when the stored login is for another URL', async () => {
    await storeLogin('https://other.example.test');
    t.env = { FACTORYDECK_URL: 'https://deck.example.test' };
    expect(await refused()).toEqual([
      "Set FACTORYDECK_RUNNER_TOKEN in the runner's .env.",
    ]);
  });

  it('takes the URL from the first argument, which needs no variable', async () => {
    await storeLogin('https://arg.example.test');
    t.env = {};
    expect(await planOf(['https://arg.example.test'])).toEqual(
      expect.arrayContaining(['https://arg.example.test']),
    );
  });

  it('asks for FACTORYDECK_URL when a runner token comes with a URL argument alone', async () => {
    t.env = { FACTORYDECK_RUNNER_TOKEN: 'fdr_x' };
    expect(await refused(['https://arg.example.test'])).toEqual([
      "Set FACTORYDECK_URL in the runner's .env.",
    ]);
  });

  it('takes a runner token with a URL argument when FACTORYDECK_URL is set', async () => {
    t.env = {
      FACTORYDECK_URL: 'https://arg.example.test',
      FACTORYDECK_RUNNER_TOKEN: 'fdr_x',
    };
    expect(await planOf(['https://arg.example.test'])).toEqual(
      expect.arrayContaining(['https://arg.example.test']),
    );
  });

  it.each([
    [['--server', 'https://arg.example.test']],
    [['--label', 'gpu', 'https://arg.example.test']],
    [['--slots=2', 'https://arg.example.test']],
  ])('finds the URL argument where the CLI does: %j', async (args) => {
    await storeLogin('https://arg.example.test');
    t.env = {};
    expect(await planOf(args)).toEqual(expect.arrayContaining(args));
  });

  it('names the runner after a stored login, which the runner uses without a token', async () => {
    await storeLogin('https://deck.example.test', 'login-box');
    t.env = {
      FACTORYDECK_URL: 'https://deck.example.test',
      FACTORYDECK_RUNNER_NAME: 'box-1',
    };
    expect(((await planOf()) as string[])[0]).toBe('login-box');
    expect(t.out.at(-1)).toMatch(/^Runner login-box: /);
  });

  it('refuses an invalid FACTORYDECK_RUNNER_NAME with a stored login', async () => {
    await storeLogin('https://deck.example.test', 'login-box');
    t.env = {
      FACTORYDECK_URL: 'https://deck.example.test',
      FACTORYDECK_RUNNER_NAME: 'a b',
    };
    expect(await refused()).toEqual([
      'FACTORYDECK_RUNNER_NAME must be 1 to 64 characters from A-Z a-z 0-9 . _ -.',
    ]);
  });

  it('names the runner from the variables when the runner token is used', async () => {
    await storeLogin('https://deck.example.test', 'login-box');
    t.env = {
      FACTORYDECK_URL: 'https://deck.example.test',
      FACTORYDECK_RUNNER_TOKEN: 'fdr_x',
      FACTORYDECK_RUNNER_NAME: 'box-1',
    };
    expect(((await planOf()) as string[])[0]).toBe('box-1');
  });

  it('leaves an invalid URL to the CLI, which gives its own message', async () => {
    t.env = { FACTORYDECK_URL: 'deck.example.test' };
    expect(await planOf()).toEqual(expect.arrayContaining(['container-1']));
    expect(serverOrigin('deck.example.test')).toBeUndefined();
    expect(invalidServerUrl('deck.example.test')).toContain('http://');
  });

  it('reads the URL the way the CLI does', () => {
    for (const url of [
      'https://Deck.example.test:443/x',
      'http://a.test:8080',
      'https://user:pw@a.test',
      'ftp://a.test',
      ' https://a.test/ ',
    ]) {
      expect(variables.serverOrigin(url)).toBe(serverOrigin(url));
    }
  });
});

describe('the runner setup: the runner name', () => {
  it('uses FACTORYDECK_RUNNER_NAME when set', async () => {
    t.env['FACTORYDECK_RUNNER_NAME'] = ' build-7 ';
    await writeFile(t.hostHostnameFile, 'host-a\n');
    expect(await planOf()).toEqual(expect.arrayContaining(['build-7']));
  });

  it.each(['a b', 'x'.repeat(65), 'é'])('refuses the name %j', async (name) => {
    t.env['FACTORYDECK_RUNNER_NAME'] = name;
    expect(await refused()).toEqual([
      'FACTORYDECK_RUNNER_NAME must be 1 to 64 characters from A-Z a-z 0-9 . _ -.',
    ]);
    expect(isRunnerName(name)).toBe(false);
  });

  it("takes the Docker host's name, cleaned, before the container's", async () => {
    await writeFile(t.hostHostnameFile, `my host é${'x'.repeat(80)}\n`);
    const [name] = (await planOf()) as string[];
    expect(name).toBe(`my-host--${'x'.repeat(55)}`);
    expect(name).toBe(defaultRunnerName(`my host é${'x'.repeat(80)}`));
  });

  it("falls back to the container's hostname without the host's, or with an empty one", async () => {
    expect(((await planOf()) as string[])[0]).toBe('container-1');
    await writeFile(t.hostHostnameFile, ' \n');
    t.calls = [];
    expect(((await planOf()) as string[])[0]).toBe('container-1');
  });
});

describe('the runner setup: slots and labels', () => {
  it('maps the variables to --slots and --label, labels split, trimmed, lower-cased and merged', async () => {
    t.env['FACTORYDECK_RUNNER_SLOTS'] = ' 03 ';
    t.env['FACTORYDECK_RUNNER_LABELS'] = ' GPU, ,linux,gpu,, ';
    const plan = (await planOf()) as string[];
    expect(plan.slice(1, 7)).toEqual([
      '--slots',
      '3',
      '--label',
      'gpu',
      '--label',
      'linux',
    ]);
  });

  it('lets the arguments win: a --label or --slots argument replaces the variable', async () => {
    t.env['FACTORYDECK_RUNNER_SLOTS'] = '3';
    t.env['FACTORYDECK_RUNNER_LABELS'] = 'gpu,linux';
    const plan = (await planOf(['--label=arm', '--slots', '2'])) as string[];
    expect(plan.slice(1, 4)).toEqual(['--label=arm', '--slots', '2']);
    expect(plan).not.toContain('gpu');
    expect(plan).not.toContain('3');
  });

  it.each(['0', '17', '1.5', 'two', '-1'])(
    'stops on FACTORYDECK_RUNNER_SLOTS=%s',
    async (slots) => {
      t.env['FACTORYDECK_RUNNER_SLOTS'] = slots;
      expect(await refused()).toEqual([
        'FACTORYDECK_RUNNER_SLOTS must be a whole number from 1 to 16',
      ]);
    },
  );

  it('stops on an invalid label or more than 20, with the messages of --label', async () => {
    t.env['FACTORYDECK_RUNNER_LABELS'] = 'ok,-bad';
    expect(await refused()).toEqual([options.LABEL_INVALID]);
    t.err = [];
    t.env['FACTORYDECK_RUNNER_LABELS'] = Array.from(
      { length: 21 },
      (_, index) => `l${String(index)}`,
    ).join(',');
    expect(await refused()).toEqual([options.LABELS_TOO_MANY]);
  });

  it('keeps the rules of --slots and --label', () => {
    expect(variables.MAX_SLOTS).toBe(options.MAX_SLOTS);
    expect(variables.MAX_LABELS).toBe(options.MAX_LABELS);
    expect(variables.LABEL_INVALID).toBe(options.LABEL_INVALID);
    expect(variables.LABELS_TOO_MANY).toBe(options.LABELS_TOO_MANY);
  });
});

describe('the runner setup: secrets', () => {
  it('masks the same variables as the runner', async () => {
    const { SECRET_VARIABLES: runner } =
      await import('../cli/src/runner/texts.ts');
    const { SECRET_VARIABLES: setupOwn } =
      await import('./runner-setup/setup.ts');
    expect(setupOwn).toEqual(runner);
  });
});
