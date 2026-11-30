import { mkdir, readFile, readdir, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { runIn } from './test/fake-context.ts';
import { fakeLaunchd, fakeTasks } from './test/fake-scheduler.ts';
import {
  NOTHING,
  REMOVED,
  SCHEDULED,
  failed,
  useScheduled,
} from './test/schedule-fixtures.ts';

const h = useScheduled();

describe('the schedule on macOS', () => {
  const agents = () => path.join(h.context.homedir, 'Library', 'LaunchAgents');
  const agent = () => path.join(agents(), 'com.factorydeck.push.plist');

  async function otherAgent(): Promise<string> {
    await mkdir(agents(), { recursive: true });
    const file = path.join(agents(), 'test.example.backup.plist');
    await writeFile(file, '<plist/>');
    return file;
  }

  it('writes its LaunchAgent and loads it', async () => {
    const launchd = fakeLaunchd();
    launchd.loaded.set('test.example.backup', '<plist/>');
    h.use('darwin', launchd);
    h.context.entryFile = path.join(h.context.homedir, 'a & <b>', 'main.js');
    expect(await h.shown()).toBe('Schedule: none');
    expect(await h.install()).toEqual(SCHEDULED);
    const plist = await readFile(agent(), 'utf8');
    expect(plist).toContain(
      [
        '  <key>ProgramArguments</key>',
        '  <array>',
        `    <string>${h.context.nodePath}</string>`,
        `    <string>${h.context.homedir}/a &amp; &lt;b&gt;/main.js</string>`,
        '    <string>push</string>',
        '    <string>--hook</string>',
        '  </array>',
        '  <key>StartInterval</key>',
        '  <integer>600</integer>',
      ].join('\n'),
    );
    expect(launchd.loaded.get('com.factorydeck.push')).toBe(plist);
    expect(launchd.calls.at(-1)).toEqual([
      'launchctl',
      'bootstrap',
      'gui/501',
      agent(),
    ]);
    expect(launchd.loaded.has('test.example.backup')).toBe(true);
    expect(await h.shown()).toBe('Schedule: every 10 minutes');
  });

  it('replaces its own agent when installed twice, then removes only it', async () => {
    const other = await otherAgent();
    const launchd = fakeLaunchd();
    h.use('darwin', launchd);
    await h.install();
    h.context.nodePath = '/opt/node-26/bin/node';
    expect(await h.install()).toEqual(SCHEDULED);
    expect(launchd.loaded.get('com.factorydeck.push')).toContain(
      '/opt/node-26/bin/node',
    );
    expect(await readdir(agents())).toHaveLength(2);
    expect(await h.uninstall()).toEqual(REMOVED);
    expect(await readdir(agents())).toEqual([path.basename(other)]);
    expect(launchd.loaded.size).toBe(0);
    expect(await h.uninstall()).toEqual(NOTHING);
    expect(await h.shown()).toBe('Schedule: none');
  });

  it('removes a file launchd has not loaded, and unloads an agent whose file is gone', async () => {
    const launchd = fakeLaunchd();
    h.use('darwin', launchd);
    await h.install();
    launchd.loaded.clear();
    expect(await h.uninstall()).toEqual(REMOVED);
    await expect(stat(agent())).rejects.toThrow('ENOENT');
    launchd.loaded.set('com.factorydeck.push', '<plist/>');
    expect(await h.uninstall()).toEqual(REMOVED);
  });

  it('leaves no file behind when launchd refuses the agent', async () => {
    const launchd = fakeLaunchd();
    launchd.refused = 'Bootstrap failed: 125: Domain does not support it\n';
    h.use('darwin', launchd);
    expect(await h.install()).toEqual(
      failed(
        'Could not install the schedule: Bootstrap failed: 125: Domain does not support it.',
      ),
    );
    await expect(stat(agent())).rejects.toThrow('ENOENT');
    expect(await h.shown()).toBe('Schedule: none');
  });

  async function refusedReinstall(loaded: boolean) {
    const launchd = fakeLaunchd();
    h.use('darwin', launchd);
    await h.install();
    const before = await readFile(agent(), 'utf8');
    if (!loaded) launchd.loaded.clear();
    h.context.nodePath = '/opt/node-26/bin/node';
    h.context.runScheduler = async (command, args, input) => {
      launchd.refused =
        args[0] === 'bootstrap' &&
        (await readFile(agent(), 'utf8')).includes('node-26')
          ? 'Bootstrap failed: 5\n'
          : undefined;
      return launchd.run(command, args, input);
    };
    expect(await h.install()).toEqual(
      failed('Could not install the schedule: Bootstrap failed: 5.'),
    );
    expect(await readFile(agent(), 'utf8')).toBe(before);
    return { before, agents: launchd.loaded };
  }

  it('puts the earlier agent back, loaded, when launchd refuses the new one', async () => {
    const { before, agents } = await refusedReinstall(true);
    expect([...agents]).toEqual([['com.factorydeck.push', before]]);
    expect(await h.shown()).toBe('Schedule: every 10 minutes');
  });

  it('does not load an earlier agent that was not loaded', async () => {
    const { agents } = await refusedReinstall(false);
    expect(agents.size).toBe(0);
  });

  it('says which file it cannot remove', async () => {
    h.use('darwin', fakeLaunchd());
    await mkdir(agent(), { recursive: true });
    expect(await h.uninstall()).toEqual(
      failed(`Could not remove the schedule: could not remove ${agent()}.`),
    );
  });

  it('keeps the file when launchctl cannot be reached', async () => {
    const launchd = fakeLaunchd();
    h.use('darwin', launchd);
    await h.install();
    launchd.down = 'Could not connect to the launchd domain\n';
    expect(await h.uninstall()).toEqual(
      failed(
        'Could not remove the schedule: Could not connect to the launchd domain.',
      ),
    );
    expect((await stat(agent())).isFile()).toBe(true);
  });

  it('says why when there is no launchctl command', async () => {
    expect(await h.install()).toEqual(
      failed(
        'Could not install the schedule: the launchctl command was not found.',
      ),
    );
    await expect(stat(agent())).rejects.toThrow('ENOENT');
    expect(await h.uninstall()).toEqual(NOTHING);
  });

  it('says which file it cannot write', async () => {
    h.use('darwin', fakeLaunchd());
    await writeFile(path.join(h.context.homedir, 'Library'), 'a file');
    expect((await h.install()).stderr[0]).toMatch(
      /^Could not install the schedule: could not (read|write) .*com\.factorydeck\.push\.plist\.$/,
    );
  });
});

describe('the schedule on Windows', () => {
  const OTHER = { Backup: ['/Create'] };

  it('creates its task, replaces it when installed twice, then removes only it', async () => {
    const tasks = fakeTasks(OTHER);
    h.use('win32', tasks);
    expect(await h.shown()).toBe('Schedule: none');
    expect(await h.install()).toEqual(SCHEDULED);
    h.context.nodePath = 'C:\\Program Files\\nodejs\\node.exe';
    expect(await h.install()).toEqual(SCHEDULED);
    expect([...tasks.tasks.keys()]).toEqual(['Backup', 'FactoryDeck push']);
    expect(tasks.tasks.get('FactoryDeck push')).toEqual([
      '/Create',
      '/TN',
      'FactoryDeck push',
      '/SC',
      'MINUTE',
      '/MO',
      '10',
      '/TR',
      `"C:\\Program Files\\nodejs\\node.exe" "${h.context.entryFile}" push --hook`,
      '/F',
    ]);
    expect(await h.shown()).toBe('Schedule: every 10 minutes');
    expect(await h.uninstall()).toEqual(REMOVED);
    expect([...tasks.tasks.keys()]).toEqual(['Backup']);
    expect(await h.uninstall()).toEqual(NOTHING);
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
