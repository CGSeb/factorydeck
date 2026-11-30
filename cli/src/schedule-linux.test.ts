import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { cronLine } from './schedule/cron.ts';
import { runIn } from './test/fake-context.ts';
import { fakeCrontab } from './test/fake-scheduler.ts';
import {
  NOTHING,
  REMOVED,
  SCHEDULED,
  failed,
  useScheduled,
} from './test/schedule-fixtures.ts';

const h = useScheduled();

describe('the schedule on Linux', () => {
  const OTHERS = [
    '# m h  dom mon dow   command',
    'MAILTO=ada@example.test',
    '',
    '0 3 * * * /usr/local/bin/backup --note "factorydeck push --hook"',
    '*/5 * * * * echo "# factorydeck-schedule" > /tmp/note',
  ]
    .map((line) => `${line}\n`)
    .join('');

  const ourLine = () =>
    `*/10 * * * * '${h.context.nodePath}' '${h.context.entryFile}' push --hook # factorydeck-schedule`;

  it('adds one marked line to a crontab and leaves the other tasks', async () => {
    const crontab = fakeCrontab(OTHERS);
    h.use('linux', crontab);
    expect(await h.shown()).toBe('Schedule: none');
    expect(await h.install()).toEqual(SCHEDULED);
    expect(crontab.table?.toString()).toBe(`${OTHERS}${ourLine()}\n`);
    expect(await h.shown()).toBe('Schedule: every 10 minutes');
  });

  it('replaces its own line when installed twice, with the new paths', async () => {
    const crontab = fakeCrontab(OTHERS);
    h.use('linux', crontab);
    await h.install();
    h.context.nodePath = '/opt/node-26/bin/node';
    expect(await h.install()).toEqual(SCHEDULED);
    expect(crontab.table?.toString()).toBe(`${OTHERS}${ourLine()}\n`);
  });

  it('merges duplicates of its line, a CRLF one included, into one', async () => {
    const crontab = fakeCrontab(
      `1 * * * * a # factorydeck-schedule\r\n${OTHERS}2 * * * * b # factorydeck-schedule  \n`,
    );
    h.use('linux', crontab);
    await h.install();
    expect(crontab.table?.toString()).toBe(`${OTHERS}${ourLine()}\n`);
  });

  it('removes only its line, then finds no schedule and writes nothing', async () => {
    const crontab = fakeCrontab(OTHERS);
    h.use('linux', crontab);
    await h.install();
    expect(await h.uninstall()).toEqual(REMOVED);
    expect(crontab.table?.toString()).toBe(OTHERS);
    crontab.calls.length = 0;
    expect(await h.uninstall()).toEqual(NOTHING);
    expect(crontab.calls).toEqual([['crontab', '-l']]);
    expect(await h.shown()).toBe('Schedule: none');
  });

  it('starts from a user with no crontab, and leaves none behind', async () => {
    const crontab = fakeCrontab();
    h.use('linux', crontab);
    expect(await h.uninstall()).toEqual(NOTHING);
    expect(await h.install()).toEqual(SCHEDULED);
    expect(crontab.table?.toString()).toBe(`${ourLine()}\n`);
    expect(await h.uninstall()).toEqual(REMOVED);
    expect(crontab.table).toBeUndefined();
  });

  it('writes the bytes of the other lines back as they are', async () => {
    const latin1 = Buffer.from('# sauvegarde d\u00e9j\u00e0 faite\n', 'latin1');
    const crontab = fakeCrontab(latin1);
    h.use('linux', crontab);
    h.context.entryFile = path.join(h.context.homedir, 'Zoé', 'main.js');
    await h.install();
    expect(crontab.table).toEqual(
      Buffer.concat([latin1, Buffer.from(`${ourLine()}\n`, 'utf8')]),
    );
    await h.uninstall();
    expect(crontab.table).toEqual(latin1);
  });

  it('ends a last line that had no newline before adding its own', async () => {
    const crontab = fakeCrontab('0 3 * * * backup');
    h.use('linux', crontab);
    await h.install();
    expect(crontab.table?.toString()).toBe(`0 3 * * * backup\n${ourLine()}\n`);
  });

  it('does not count a commented-out line as installed', async () => {
    h.use('linux', fakeCrontab('# */10 * * * * x # factorydeck-schedule\n'));
    expect(await h.shown()).toBe('Schedule: none');
  });

  it('quotes the paths for the shell and escapes the percent signs for cron', () => {
    expect(
      cronLine(["/opt/o'neil $x/node", '/srv/100%/main.js', 'push', '--hook']),
    ).toBe(
      "*/10 * * * * '/opt/o'\\''neil $x/node' '/srv/100\\%/main.js' push --hook # factorydeck-schedule",
    );
  });

  it.each([
    ['install', 'Could not install the schedule'],
    ['uninstall', 'Could not remove the schedule'],
  ])(
    'writes nothing when the crontab cannot be read: %s',
    async (action, message) => {
      const crontab = fakeCrontab(OTHERS);
      crontab.down = 'You (ada) are not allowed to use this program.\n';
      h.use('linux', crontab);
      expect(await runIn(h.context, ['schedule', action])).toEqual(
        failed(`${message}: You (ada) are not allowed to use this program.`),
      );
      expect(crontab.calls).toEqual([['crontab', '-l']]);
      expect(await h.shown()).toBe('Schedule: none');
    },
  );

  it('says why when there is no crontab command', async () => {
    h.context.platform = 'linux';
    expect(await h.install()).toEqual(
      failed(
        'Could not install the schedule: the crontab command was not found.',
      ),
    );
    expect(await h.shown()).toBe('Schedule: none');
  });

  it('says why when the crontab cannot be written', async () => {
    const crontab = fakeCrontab();
    h.use('linux', crontab);
    h.context.runScheduler = (command, args, input) =>
      args[0] === '-'
        ? Promise.resolve({
            code: 1,
            stdout: Buffer.alloc(0),
            stderr: Buffer.from('\ncrontabs/ada: Permission denied\n'),
          })
        : crontab.run(command, args, input);
    expect(await h.install()).toEqual(
      failed(
        'Could not install the schedule: crontabs/ada: Permission denied.',
      ),
    );
  });

  it('gives the exit code of a command that says nothing', async () => {
    h.context.platform = 'linux';
    h.context.runScheduler = () =>
      Promise.resolve({
        code: 2,
        stdout: Buffer.alloc(0),
        stderr: Buffer.alloc(0),
      });
    expect(await h.install()).toEqual(
      failed('Could not install the schedule: crontab exited with code 2.'),
    );
  });

  it('uses the Linux crontab under WSL and says when cron runs', async () => {
    const crontab = fakeCrontab();
    h.use('linux', crontab);
    h.context.env['WSL_DISTRO_NAME'] = 'Ubuntu';
    expect(await h.install()).toEqual({
      code: 0,
      stdout: [
        'Scheduled every 10 minutes.',
        'WSL runs cron only while a WSL session is open.',
      ],
      stderr: [],
    });
    expect(crontab.table?.toString()).toBe(`${ourLine()}\n`);
    expect(await h.uninstall()).toEqual(REMOVED);
  });
});
