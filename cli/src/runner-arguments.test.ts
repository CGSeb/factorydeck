import { mkdir, writeFile } from 'node:fs/promises';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { COMMAND_HELP, MAIN_HELP } from './help.ts';
import { parseArguments } from './arguments.ts';
import {
  type FakeContext,
  fakeContext,
  removeContext,
  runIn,
} from './test/fake-context.ts';

let context: FakeContext;

beforeEach(async () => {
  context = await fakeContext();
});

afterEach(async () => {
  await removeContext(context);
});

const SLOTS_INVALID = '--slots must be a whole number from 1 to 16';
const LABEL_INVALID =
  '--label must start with a letter or digit, then letters, digits, ., _ or -, at most 40';

describe('factorydeck runner: arguments', () => {
  it.each([
    [['runner', 'start'], undefined],
    [['runner', 'start', 'http://A.test/x'], 'http://a.test'],
    [['runner', 'start', '--server', 'http://a.test'], 'http://a.test'],
    [
      ['runner', 'start', 'http://a.test', '--server=http://a.test/'],
      'http://a.test',
    ],
  ])('reads the server of %j', (argv, origin) => {
    expect(parseArguments(argv)).toEqual({
      kind: 'runner',
      origin,
      slots: 1,
      labels: [],
    });
  });

  it.each([
    [['--slots', '1'], 1],
    [['--slots', ' 016 '], 16],
    [['--slots=007'], 7],
    [['--slots', '16'], 16],
  ])('reads %j as %i slots', (options, slots) => {
    expect(parseArguments(['runner', 'start', ...options])).toMatchObject({
      kind: 'runner',
      slots,
    });
  });

  it('trims, lower-cases, keeps once and sorts the labels', () => {
    expect(
      parseArguments([
        'runner',
        'start',
        '--label',
        ' GPU ',
        '--label=linux_x64',
        '--label',
        'gpu',
        '--label',
        '9.big-box',
      ]),
    ).toMatchObject({ labels: ['9.big-box', 'gpu', 'linux_x64'] });
  });

  it('accepts 20 distinct labels, given more times with duplicates', () => {
    const labels = Array.from({ length: 20 }, (_, i) => `l${i}`);
    const argv = [...labels, 'L0', 'l1'].flatMap((label) => ['--label', label]);
    const parsed = parseArguments(['runner', 'start', ...argv]);
    expect(parsed).toMatchObject({ kind: 'runner' });
    expect('labels' in parsed && parsed.labels).toHaveLength(20);
  });

  it.each([
    [['runner'], 'Missing runner action: start.'],
    [['runner', 'stop'], 'Unknown runner action: stop.'],
    [['runner', 'http://a.test'], 'Unknown runner action: http://a.test.'],
    [['runner', 'start', 'http://a.test', 'x'], 'Unexpected argument: x.'],
    [
      ['runner', 'start', 'http://a.test', '--server', 'http://b.test'],
      '--server http://b.test and http://a.test name different servers.',
    ],
    [
      ['runner', 'start', 'a.test'],
      'Invalid server URL: a.test. It needs http:// or https://.',
    ],
    [['runner', 'start', '--server'], 'Option --server needs a URL.'],
    [['runner', 'start', '--slots', '0'], SLOTS_INVALID],
    [['runner', 'start', '--slots', '17'], SLOTS_INVALID],
    [['runner', 'start', '--slots', '1.5'], SLOTS_INVALID],
    [['runner', 'start', '--slots', '+2'], SLOTS_INVALID],
    [['runner', 'start', '--slots', '0x2'], SLOTS_INVALID],
    [['runner', 'start', '--slots', '-1'], SLOTS_INVALID],
    [['runner', 'start', '--slots', '1e1'], SLOTS_INVALID],
    [['runner', 'start', '--slots='], SLOTS_INVALID],
    [['runner', 'start', '--slots', '  '], SLOTS_INVALID],
    [['runner', 'start', '--slots'], SLOTS_INVALID],
    [['runner', 'start', '--slots', '--label', 'x'], SLOTS_INVALID],
    [['runner', 'start', 'x', '--label', 'gpu!'], LABEL_INVALID],
    [
      ['runner', 'start', '--slots', '2', '--slots', '2'],
      '--slots can be given once',
    ],
    [['runner', 'start', '--label'], LABEL_INVALID],
    [['runner', 'start', '--label='], LABEL_INVALID],
    [['runner', 'start', '--label', '-gpu'], LABEL_INVALID],
    [['runner', 'start', '--label', 'g p u'], LABEL_INVALID],
    [['runner', 'start', '--label', 'gpu!'], LABEL_INVALID],
    [['runner', 'start', '--label', 'a'.repeat(41)], LABEL_INVALID],
    [
      [
        'runner',
        'start',
        ...Array.from({ length: 21 }, (_, i) => `--label=l${i}`),
      ],
      '--label can be given at most 20 times',
    ],
    [['runner', 'start', '--slots', '0', '--help'], SLOTS_INVALID],
    [['runner', 'start', '--verbose'], 'Unknown option: --verbose.'],
  ])('exits 2 for %j', async (argv, message) => {
    expect(await runIn(context, argv)).toEqual({
      code: 2,
      stdout: [],
      stderr: [message, ...COMMAND_HELP.runner],
    });
  });

  it.each([
    [['status', '--slots', '2'], 'Unknown option: --slots.'],
    [['push', '--label', 'gpu'], 'Unknown option: --label.'],
    [['hooks', 'install', '--label=gpu'], 'Unknown option: --label.'],
    [['login', 'http://a.test', '--slots=1'], 'Unknown option: --slots.'],
    [['--slots', '2'], 'Unknown option: --slots.'],
  ])(
    'refuses the runner options on other commands: %j',
    async (argv, message) => {
      const ran = await runIn(context, argv);
      expect(ran.code).toBe(2);
      expect(ran.stderr[0]).toBe(message);
    },
  );

  it('checks the usage before reading the credentials', async () => {
    await mkdir(context.home, { recursive: true });
    await writeFile(context.credentials, '{ not json');
    expect(
      (await runIn(context, ['runner', 'start', '--slots', '0'])).code,
    ).toBe(2);
  });
});

describe('factorydeck runner: help', () => {
  it.each([
    [['runner', '--help']],
    [['runner', 'start', '-h']],
    [['-h', 'runner']],
  ])('prints the help of runner for %j', async (argv) => {
    expect(await runIn(context, argv)).toEqual({
      code: 0,
      stdout: COMMAND_HELP.runner,
      stderr: [],
    });
  });

  it('shows the usage, the warning and the options', () => {
    const help = COMMAND_HELP.runner;
    expect(help[0]).toBe('Usage: factorydeck runner start [<url>]');
    expect(help.join(' ')).toContain(
      'A runner lets coding agents run every command without asking for permission. Run it only in a container or a virtual machine.',
    );
    expect(
      help.filter((line) => /^ {2}--(slots|label|server) /.test(line)),
    ).toHaveLength(3);
  });

  it('lists runner start among the commands', () => {
    expect(
      MAIN_HELP.filter((line) => line.startsWith('  runner start ')),
    ).toHaveLength(1);
  });
});
