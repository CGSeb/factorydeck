import { readFile, stat, writeFile } from 'node:fs/promises';
import { parse } from 'smol-toml';
import { describe, expect, it } from 'vitest';
import { runIn } from './test/fake-context.ts';
import {
  agents,
  args,
  claudeFile,
  codexFile,
  command,
  notifyLine,
  ourGroup,
  readJson,
  useHooked,
} from './test/hooks-fixtures.ts';

const h = useHooked();

describe('factorydeck hooks install in Claude Code', () => {
  it('prints not found for an agent whose folder is missing', async () => {
    expect(await runIn(h.context, ['hooks', 'install'])).toEqual({
      code: 0,
      stdout: ['Claude Code: not found.', 'Codex: not found.'],
      stderr: [],
    });
  });

  it('creates the missing settings files with the hook of each agent', async () => {
    await agents(h);
    expect(await runIn(h.context, ['hooks', 'install'])).toEqual({
      code: 0,
      stdout: ['Claude Code: hooks installed.', 'Codex: notify installed.'],
      stderr: [],
    });
    expect(await readFile(claudeFile(h), 'utf8')).toBe(
      `${JSON.stringify(
        { hooks: { Stop: [ourGroup(h)], SessionEnd: [ourGroup(h)] } },
        null,
        2,
      )}\n`,
    );
    expect(await readFile(codexFile(h), 'utf8')).toBe(`${notifyLine(h)}\n`);
    expect(parse(await readFile(codexFile(h), 'utf8'))['notify']).toEqual(
      args(h),
    );
  });

  it('counts an empty file as empty settings', async () => {
    await agents(h);
    await writeFile(claudeFile(h), '');
    await writeFile(codexFile(h), '  \n');
    const ran = await runIn(h.context, ['hooks', 'install']);
    expect(ran.code).toBe(0);
    expect(await readJson(claudeFile(h))).toEqual({
      hooks: { Stop: [ourGroup(h)], SessionEnd: [ourGroup(h)] },
    });
    expect(await readFile(codexFile(h), 'utf8')).toBe(`  \n${notifyLine(h)}\n`);
  });

  it('adds nothing the second time', async () => {
    await agents(h);
    await runIn(h.context, ['hooks', 'install']);
    const claude = await readFile(claudeFile(h), 'utf8');
    const codex = await readFile(codexFile(h), 'utf8');
    const before = (await stat(claudeFile(h))).mtimeMs;
    expect(await runIn(h.context, ['hooks', 'install'])).toEqual({
      code: 0,
      stdout: ['Claude Code: already installed.', 'Codex: already installed.'],
      stderr: [],
    });
    expect(await readFile(claudeFile(h), 'utf8')).toBe(claude);
    expect(await readFile(codexFile(h), 'utf8')).toBe(codex);
    expect((await stat(claudeFile(h))).mtimeMs).toBe(before);
  });

  it('keeps every other setting, hook and key order of settings.json', async () => {
    await agents(h);
    const other = { type: 'command', command: 'echo done' };
    await writeFile(
      claudeFile(h),
      JSON.stringify({
        model: 'opus',
        hooks: {
          PreToolUse: [{ matcher: 'Bash', hooks: [other] }],
          Stop: [{ hooks: [other] }],
        },
        permissions: { allow: ['Read'] },
      }),
    );
    const ran = await runIn(h.context, ['hooks', 'install']);
    expect(ran.stdout[0]).toBe('Claude Code: hooks installed.');
    const text = await readFile(claudeFile(h), 'utf8');
    expect(text.endsWith('}\n')).toBe(true);
    const saved = JSON.parse(text) as Record<string, unknown>;
    expect(Object.keys(saved)).toEqual(['model', 'hooks', 'permissions']);
    expect(saved).toEqual({
      model: 'opus',
      hooks: {
        PreToolUse: [{ matcher: 'Bash', hooks: [other] }],
        Stop: [{ hooks: [other] }, ourGroup(h)],
        SessionEnd: [ourGroup(h)],
      },
      permissions: { allow: ['Read'] },
    });
  });

  it('adds only the missing event', async () => {
    await agents(h);
    const settings = { hooks: { Stop: [ourGroup(h)] } };
    await writeFile(claudeFile(h), JSON.stringify(settings));
    const ran = await runIn(h.context, ['hooks', 'install']);
    expect(ran.stdout[0]).toBe('Claude Code: hooks installed.');
    expect(await readJson(claudeFile(h))).toEqual({
      hooks: { Stop: [ourGroup(h)], SessionEnd: [ourGroup(h)] },
    });
  });

  it('replaces one of its own entries with another path, never adding it twice', async () => {
    await agents(h);
    const old = '"/old/node" "/old/factorydeck/dist/main.js" push --hook';
    await writeFile(
      claudeFile(h),
      JSON.stringify({
        hooks: {
          Stop: [ourGroup(h, old), ourGroup(h, old)],
          SessionEnd: [ourGroup(h, command(h))],
        },
      }),
    );
    await writeFile(
      codexFile(h),
      "notify = ['/old/node', '/old/factorydeck/dist/main.js', 'push', '--hook']\n",
    );
    expect((await runIn(h.context, ['hooks', 'install'])).stdout).toEqual([
      'Claude Code: hooks updated.',
      'Codex: notify updated.',
    ]);
    expect(await readJson(claudeFile(h))).toEqual({
      hooks: { Stop: [ourGroup(h)], SessionEnd: [ourGroup(h)] },
    });
    expect(await readFile(codexFile(h), 'utf8')).toBe(`${notifyLine(h)}\n`);
  });

  it('leaves another Codex notify program alone', async () => {
    await agents(h);
    const text = 'notify = ["/usr/bin/notify-send", "done"]\n';
    await writeFile(codexFile(h), text);
    expect(await runIn(h.context, ['hooks', 'install'])).toEqual({
      code: 0,
      stdout: [
        'Claude Code: hooks installed.',
        'Codex: notify already used by /usr/bin/notify-send; add factorydeck push --hook to it by hand.',
      ],
      stderr: [],
    });
    expect(await readFile(codexFile(h), 'utf8')).toBe(text);
  });

  it.each([
    ['{ "model": ', 'not JSON'],
    ['[]', 'an array'],
    ['{ "hooks": [] }', 'hooks as an array'],
    ['{ "hooks": { "Stop": {} } }', 'an event that is no array'],
    [
      '{ "hooks": { "Stop": [{ "hooks": "x" }] } }',
      'a group of the wrong shape',
    ],
  ])(
    'leaves a settings.json that holds %j (%s) untouched, and still handles Codex',
    async (text) => {
      await agents(h);
      await writeFile(claudeFile(h), text);
      expect(await runIn(h.context, ['hooks', 'install'])).toEqual({
        code: 1,
        stdout: ['Codex: notify installed.'],
        stderr: [`Claude Code: could not read ${claudeFile(h)}.`],
      });
      expect(await readFile(claudeFile(h), 'utf8')).toBe(text);
    },
  );
});
