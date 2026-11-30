import { mkdir, readdir, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { beforeEach, describe, expect, it } from 'vitest';
import { runIn } from './test/fake-context.ts';
import { type FakeTasks, fakeTasks } from './test/fake-scheduler.ts';
import {
  NOTHING,
  REMOVED,
  SCHEDULED,
  failed,
  useScheduled,
} from './test/schedule-fixtures.ts';

const h = useScheduled();

describe('the schedule on Windows', () => {
  const OTHER = { Backup: ['/Create'] };
  const EARLIER = [
    '/Create',
    '/TN',
    'FactoryDeck push',
    '/SC',
    'MINUTE',
    '/MO',
    '10',
    '/TR',
    '"C:\\node.exe" "C:\\factorydeck\\main.js" push --hook',
    '/F',
  ];

  // A Windows path join on the host running the tests would not name a real folder.
  beforeEach(() => {
    h.context.env['FACTORYDECK_CLI_HOME'] = '~';
  });

  const taskFile = () => path.join(h.context.homedir, 'schedule-task.xml');

  function definitionOf(tasks: FakeTasks): string {
    const bytes = tasks.definitions.get('FactoryDeck push') ?? Buffer.alloc(0);
    expect([...bytes.subarray(0, 2)]).toEqual([0xff, 0xfe]);
    return bytes.subarray(2).toString('utf16le');
  }

  function expected(node: string, entry: string): string {
    return [
      '<?xml version="1.0" encoding="UTF-16"?>',
      '<Task version="1.2" xmlns="http://schemas.microsoft.com/windows/2004/02/mit/task">',
      '  <Triggers>',
      '    <TimeTrigger>',
      '      <Repetition>',
      '        <Interval>PT10M</Interval>',
      '      </Repetition>',
      '      <StartBoundary>2026-01-01T00:00:00</StartBoundary>',
      '    </TimeTrigger>',
      '  </Triggers>',
      '  <Principals>',
      '    <Principal id="Author">',
      '      <LogonType>InteractiveToken</LogonType>',
      '      <RunLevel>LeastPrivilege</RunLevel>',
      '    </Principal>',
      '  </Principals>',
      '  <Settings>',
      '    <DisallowStartIfOnBatteries>false</DisallowStartIfOnBatteries>',
      '    <StopIfGoingOnBatteries>false</StopIfGoingOnBatteries>',
      '  </Settings>',
      '  <Actions Context="Author">',
      '    <Exec>',
      '      <Command>%SystemRoot%\\System32\\conhost.exe</Command>',
      `      <Arguments>--headless "${node}" "${entry}" push --hook</Arguments>`,
      '    </Exec>',
      '  </Actions>',
      '</Task>',
      '',
    ].join('\r\n');
  }

  const CREATED = () => [
    '/Create',
    '/TN',
    'FactoryDeck push',
    '/XML',
    taskFile(),
    '/F',
  ];

  it('creates its task, replaces it when installed twice, then removes only it', async () => {
    const tasks = fakeTasks(OTHER);
    h.use('win32', tasks);
    expect(await h.shown()).toBe('Schedule: none');
    expect(await h.install()).toEqual(SCHEDULED);
    expect(tasks.tasks.get('FactoryDeck push')).toEqual(CREATED());
    expect(definitionOf(tasks)).toBe(
      expected(h.context.nodePath, h.context.entryFile),
    );
    h.context.nodePath = 'C:\\Program Files\\nodejs\\node.exe';
    expect(await h.install()).toEqual(SCHEDULED);
    expect([...tasks.tasks.keys()]).toEqual(['Backup', 'FactoryDeck push']);
    expect(tasks.tasks.get('Backup')).toEqual(['/Create']);
    expect(tasks.tasks.get('FactoryDeck push')).toEqual(CREATED());
    expect(definitionOf(tasks)).toBe(
      expected(h.context.nodePath, h.context.entryFile),
    );
    await expect(stat(taskFile())).rejects.toThrow('ENOENT');
    expect(await h.shown()).toBe('Schedule: every 10 minutes');
    expect(await h.uninstall()).toEqual(REMOVED);
    expect([...tasks.tasks.keys()]).toEqual(['Backup']);
    expect(await h.uninstall()).toEqual(NOTHING);
  });

  it('replaces a task created by an earlier version', async () => {
    const tasks = fakeTasks({ ...OTHER, 'FactoryDeck push': EARLIER });
    h.use('win32', tasks);
    expect(await h.shown()).toBe('Schedule: every 10 minutes');
    expect(tasks.tasks.get('FactoryDeck push')).toEqual(EARLIER);
    expect(await h.install()).toEqual(SCHEDULED);
    expect([...tasks.tasks.keys()]).toEqual(['Backup', 'FactoryDeck push']);
    expect(tasks.tasks.get('FactoryDeck push')).toEqual(CREATED());
    expect(definitionOf(tasks)).toBe(
      expected(h.context.nodePath, h.context.entryFile),
    );
  });

  it('removes a task created by an earlier version', async () => {
    const tasks = fakeTasks({ ...OTHER, 'FactoryDeck push': EARLIER });
    h.use('win32', tasks);
    expect(await h.uninstall()).toEqual(REMOVED);
    expect([...tasks.tasks.keys()]).toEqual(['Backup']);
  });

  it('escapes the paths in the definition of the task', async () => {
    const tasks = fakeTasks();
    h.use('win32', tasks);
    h.context.nodePath = 'C:\\Outils & <co>\\Zoé\\node.exe';
    await h.install();
    expect(definitionOf(tasks)).toBe(
      expected(
        'C:\\Outils &amp; &lt;co&gt;\\Zoé\\node.exe',
        h.context.entryFile,
      ),
    );
  });

  it('creates the CLI folder when it is missing', async () => {
    const tasks = fakeTasks();
    h.use('win32', tasks);
    h.context.homedir = path.join(h.context.homedir, 'new');
    expect(await h.install()).toEqual(SCHEDULED);
    expect(await readdir(h.context.homedir)).toEqual([]);
  });

  it('keeps an earlier task and leaves no file when the new one is refused', async () => {
    const tasks = fakeTasks({ 'FactoryDeck push': EARLIER });
    tasks.refused = 'ERROR: Access is denied.\r\n';
    h.use('win32', tasks);
    expect(await h.install()).toEqual(
      failed('Could not install the schedule: ERROR: Access is denied.'),
    );
    expect(tasks.tasks.get('FactoryDeck push')).toEqual(EARLIER);
    await expect(stat(taskFile())).rejects.toThrow('ENOENT');
  });

  it('says which file it cannot write', async () => {
    const tasks = fakeTasks();
    h.use('win32', tasks);
    await mkdir(taskFile());
    expect(await h.install()).toEqual(
      failed(`Could not install the schedule: could not write ${taskFile()}.`),
    );
    expect(tasks.calls).toEqual([]);
  });

  it('removes a task file that an interrupted install left', async () => {
    const tasks = fakeTasks();
    h.use('win32', tasks);
    await writeFile(taskFile(), 'left over');
    expect(await h.uninstall()).toEqual(NOTHING);
    await expect(stat(taskFile())).rejects.toThrow('ENOENT');
  });

  it.each([
    ['install', 'Could not install the schedule'],
    ['uninstall', 'Could not remove the schedule'],
  ])(
    'says why when Task Scheduler does not answer: %s',
    async (action, message) => {
      const tasks = fakeTasks(OTHER);
      tasks.down = 'ERROR: The Task Scheduler service is not available.\r\n';
      h.use('win32', tasks);
      expect(await runIn(h.context, ['schedule', action])).toEqual(
        failed(
          `${message}: ERROR: The Task Scheduler service is not available.`,
        ),
      );
      expect(await h.shown()).toBe('Schedule: none');
    },
  );

  it('says why when there is no schtasks command', async () => {
    h.context.platform = 'win32';
    for (const action of ['install', 'uninstall']) {
      const ran = await runIn(h.context, ['schedule', action]);
      expect(ran.stderr[0]).toContain('the schtasks command was not found.');
      expect(ran.code).toBe(1);
    }
  });
});
