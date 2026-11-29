import { mkdir, readFile, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { COMMAND_HELP } from './help.ts';
import { describe, expect, it } from 'vitest';
import { runIn } from './test/fake-context.ts';
import {
  agents,
  claudeFile,
  codexFile,
  command,
  ourGroup,
  readJson,
  useHooked,
} from './test/hooks-fixtures.ts';

const h = useHooked();

describe('factorydeck hooks uninstall', () => {
  it('removes only what install added', async () => {
    await agents(h);
    const other = { type: 'command', command: 'echo done' };
    const settings = {
      model: 'opus',
      hooks: {
        Stop: [{ hooks: [other] }],
        PreToolUse: [{ matcher: 'Bash', hooks: [other] }],
      },
    };
    const original = `${JSON.stringify(settings, null, 2)}\n`;
    await writeFile(claudeFile(h), original);
    const codex = '# Codex\nmodel = "gpt-5"\n\n[tui]\nanimations = false\n';
    await writeFile(codexFile(h), codex);
    await runIn(h.context, ['hooks', 'install']);
    expect(await runIn(h.context, ['hooks', 'uninstall'])).toEqual({
      code: 0,
      stdout: ['Claude Code: hooks removed.', 'Codex: notify removed.'],
      stderr: [],
    });
    expect(await readFile(claudeFile(h), 'utf8')).toBe(original);
    expect(await readFile(codexFile(h), 'utf8')).toBe(codex);
  });

  it('removes our entry from a shared group, and the hooks object left empty', async () => {
    await agents(h);
    const other = { type: 'command', command: 'echo done' };
    await writeFile(
      claudeFile(h),
      JSON.stringify({
        hooks: {
          Stop: [{ hooks: [other, { type: 'command', command: command(h) }] }],
          SessionEnd: [ourGroup(h)],
        },
      }),
    );
    await runIn(h.context, ['hooks', 'uninstall']);
    expect(await readJson(claudeFile(h))).toEqual({
      hooks: { Stop: [{ hooks: [other] }] },
    });
    await writeFile(
      claudeFile(h),
      JSON.stringify({ hooks: { Stop: [ourGroup(h)] } }),
    );
    await runIn(h.context, ['hooks', 'uninstall']);
    expect(await readJson(claudeFile(h))).toEqual({});
  });

  it('prints not installed, and not found', async () => {
    await mkdir(h.claudeDir);
    const text = 'notify = ["/usr/bin/notify-send"]\n';
    expect(await runIn(h.context, ['hooks', 'uninstall'])).toEqual({
      code: 0,
      stdout: ['Claude Code: not installed.', 'Codex: not found.'],
      stderr: [],
    });
    await mkdir(h.codexDir);
    await writeFile(codexFile(h), text);
    expect((await runIn(h.context, ['hooks', 'uninstall'])).stdout).toEqual([
      'Claude Code: not installed.',
      'Codex: not installed.',
    ]);
    expect(await readFile(codexFile(h), 'utf8')).toBe(text);
    await expect(stat(claudeFile(h))).rejects.toThrow(/ENOENT/);
  });

  it('leaves a file that does not parse untouched', async () => {
    await agents(h);
    await writeFile(claudeFile(h), '{');
    const ran = await runIn(h.context, ['hooks', 'uninstall']);
    expect(ran.code).toBe(1);
    expect(ran.stderr).toEqual([
      `Claude Code: could not read ${claudeFile(h)}.`,
    ]);
    expect(ran.stdout).toEqual(['Codex: not installed.']);
    expect(await readFile(claudeFile(h), 'utf8')).toBe('{');
  });
});

describe('factorydeck status with hooks', () => {
  async function hooksLine(): Promise<string | undefined> {
    const ran = await runIn(h.context, ['status']);
    return ran.stdout.find((line) => line.startsWith('Hooks:'));
  }

  it('lists the agents whose hooks are installed', async () => {
    expect(await hooksLine()).toBe('Hooks: none');
    await agents(h);
    await mkdir(path.dirname(h.context.entryFile), { recursive: true });
    await mkdir(path.dirname(h.context.nodePath), { recursive: true });
    await writeFile(h.context.entryFile, '');
    await writeFile(h.context.nodePath, '');
    await runIn(h.context, ['hooks', 'install']);
    expect(await hooksLine()).toBe('Hooks: Claude Code, Codex');
    await writeFile(codexFile(h), 'notify = ["/usr/bin/notify-send"]\n');
    expect(await hooksLine()).toBe('Hooks: Claude Code');
  });

  it('says when the recorded command is gone', async () => {
    await agents(h);
    await mkdir(path.dirname(h.context.nodePath), { recursive: true });
    await writeFile(h.context.nodePath, '');
    await runIn(h.context, ['hooks', 'install']);
    expect(await hooksLine()).toBe(
      `Hooks: Claude Code (command missing: ${h.context.entryFile}), Codex (command missing: ${h.context.entryFile})`,
    );
  });

  it('checks only the paths of a hand-written command', async () => {
    await agents(h);
    await writeFile(
      claudeFile(h),
      JSON.stringify({
        hooks: { Stop: [ourGroup(h, 'factorydeck push --hook')] },
      }),
    );
    await writeFile(
      codexFile(h),
      "notify = ['factorydeck', 'push', '--hook']\n",
    );
    expect(await hooksLine()).toBe('Hooks: Claude Code, Codex');
  });
});

describe('hooks arguments', () => {
  it.each([
    [['hooks'], 'Missing hooks action: install or uninstall.'],
    [['hooks', 'remove'], 'Unknown hooks action: remove.'],
    [['hooks', 'install', 'now'], 'Unexpected argument: now.'],
    [
      ['hooks', 'install', '--server', 'http://a.test'],
      'Option --server does not apply to hooks.',
    ],
  ])('makes %j a usage error', async (argv, message) => {
    expect(await runIn(h.context, argv)).toEqual({
      code: 2,
      stdout: [],
      stderr: [message, ...COMMAND_HELP.hooks],
    });
  });

  it('prints the help of hooks', async () => {
    expect(await runIn(h.context, ['hooks', '--help'])).toEqual({
      code: 0,
      stdout: COMMAND_HELP.hooks,
      stderr: [],
    });
  });
});
