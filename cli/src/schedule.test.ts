import { describe, expect, it } from 'vitest';
import { runScheduler, schedulerRunner } from './exec.ts';
import { runIn } from './test/fake-context.ts';
import { fakeCrontab } from './test/fake-scheduler.ts';
import { failed, useScheduled } from './test/schedule-fixtures.ts';

const h = useScheduled();

describe('factorydeck schedule', () => {
  it('refuses to schedule a CLI run from the npx cache', async () => {
    const crontab = fakeCrontab();
    h.use('linux', crontab);
    h.context.entryFile = '/home/ada/.npm/_npx/1a2b/node_modules/.bin/main.js';
    expect(await h.install()).toEqual(
      failed('Install globally first: npm i -g factorydeck'),
    );
    expect(crontab.calls).toEqual([]);
  });

  it.each([
    [[], 'Missing schedule action: install or uninstall.'],
    [['start'], 'Unknown schedule action: start.'],
    [['install', 'now'], 'Unexpected argument: now.'],
    [
      ['install', '--server', 'https://deck.example.test'],
      'Option --server does not apply to schedule.',
    ],
  ])('rejects %j as a usage error', async (rest, message) => {
    const ran = await runIn(h.context, ['schedule', ...rest]);
    expect(ran.code).toBe(2);
    expect(ran.stderr.slice(0, 2)).toEqual([
      message,
      'Usage: factorydeck schedule install',
    ]);
  });

  it('describes the command', async () => {
    const ran = await runIn(h.context, ['schedule', '--help']);
    expect(ran.code).toBe(0);
    expect(ran.stdout[0]).toBe('Usage: factorydeck schedule install');
  });
});

describe('running a scheduler command', () => {
  it('writes the input and returns the bytes and the exit code', async () => {
    const answer = await runScheduler(
      process.execPath,
      [
        '-e',
        'process.stdin.pipe(process.stdout); process.stderr.write("no"); process.exitCode = 3',
      ],
      Buffer.from([0xe9, 0x0a]),
    );
    expect(answer).toEqual({
      code: 3,
      stdout: Buffer.from([0xe9, 0x0a]),
      stderr: Buffer.from('no'),
    });
  });

  it('stops a command that does not answer in time', async () => {
    const run = schedulerRunner(200);
    expect(
      await run(process.execPath, ['-e', 'setTimeout(() => {}, 60_000)']),
    ).toEqual({ failure: `${process.execPath} did not answer` });
  });

  it('names a command that does not exist', async () => {
    const missing = 'factorydeck-no-such-command';
    expect(await runScheduler(missing, [], Buffer.alloc(1 << 20))).toEqual({
      failure: `the ${missing} command was not found`,
    });
  });
});

describe('the reason a schedule could not change', () => {
  it('ends the reason with one full stop', async () => {
    const crontab = fakeCrontab();
    crontab.down = 'Permission denied...\n';
    h.use('linux', crontab);
    expect(await h.install()).toEqual(
      failed('Could not install the schedule: Permission denied.'),
    );
  });

  it('keeps a long run of dots that a character ends', async () => {
    const reason = `${'.'.repeat(10_000)}x`;
    const crontab = fakeCrontab();
    crontab.down = reason;
    h.use('linux', crontab);
    expect(await h.uninstall()).toEqual(
      failed(`Could not remove the schedule: ${reason}.`),
    );
  });
});
